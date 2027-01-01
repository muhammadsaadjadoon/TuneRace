"""The race: every search gets the same number of trials, the same rows and the same folds."""

from __future__ import annotations

import os
import threading
import time
import warnings
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from queue import PriorityQueue

import numpy as np
import pandas as pd
from sklearn.exceptions import ConvergenceWarning
from sklearn.model_selection import KFold, StratifiedKFold, TimeSeriesSplit
from threadpoolctl import threadpool_limits

from . import search
from .data import DataError, Encoder, split
from .measure import METRICS, beats, curve_of_pool, each, loss, needed
from .space import MODELS, build, snap, space, values

METHODS = ("grid", "random", "bayes")
SIZES = {"quick": {"budget": 16, "runs": 3, "rows": 4000}, "normal": {"budget": 24, "runs": 4, "rows": 8000}, "thorough": {"budget": 40, "runs": 6, "rows": 16000}}
warnings.filterwarnings("ignore", category=ConvergenceWarning)  # the number of passes is fixed on purpose


@dataclass
class Kept:
    """Everything that is needed to score new rows."""

    encoder: Encoder
    model: object
    task: str
    classes: list[str]
    centre: float = 0.0
    spread: float = 1.0

    def scores(self, X: pd.DataFrame) -> np.ndarray:
        return output(self.model, self.encoder.transform(X), self.task, self.centre, self.spread)


def output(model, Z: np.ndarray, task: str, centre: float, spread: float) -> np.ndarray:
    return model.predict(Z) * spread + centre if task == "number" else model.predict_proba(Z)


class Bench:
    """Measures settings by cross-validation, and never measures the same settings twice."""

    def __init__(self, model: str, task: str, metric: str, Z: np.ndarray, y: np.ndarray, by_time: bool):
        self.model, self.task, self.metric, self.Z, self.y = model, task, metric, Z, y
        maker = TimeSeriesSplit(3) if by_time else StratifiedKFold(3, shuffle=True, random_state=0) if task != "number" else KFold(3, shuffle=True, random_state=0)
        self.folds = list(maker.split(Z, y))
        self.known: dict[tuple, Future] = {}
        self.lock = threading.Lock()

    def fit(self, v: dict, Z: np.ndarray, y: np.ndarray) -> tuple[object, float, float]:
        centre, spread = (float(y.mean()), float(y.std()) or 1.0) if self.task == "number" else (0.0, 1.0)
        if "batch_size" in v:
            v = {**v, "batch_size": min(v["batch_size"], len(Z))}
        return build(self.model, self.task, v).fit(Z, (y - centre) / spread if self.task == "number" else y), centre, spread

    def measure(self, v: dict) -> dict:
        key = tuple(v.items())
        with self.lock:
            mine = key not in self.known
            f = self.known.setdefault(key, Future())
        if mine:
            try:
                f.set_result(self._measure(v))
            except BaseException as e:
                f.set_exception(e)
        return f.result()

    def _measure(self, v: dict) -> dict:
        start, out = time.thread_time(), []
        for a, b in self.folds:
            try:
                m, c, s = self.fit(v, self.Z[a], self.y[a])
                p = output(m, self.Z[b], self.task, c, s)
                x = loss(self.metric, self.y[b], p) if np.isfinite(p).all() else np.nan
            except (ValueError, FloatingPointError):  # settings that break the model, such as a far too large learning rate
                x = np.nan
            out.append(x)
        return {"loss": float(np.mean(out)), "sd": float(np.std(out)), "sec": time.thread_time() - start}


def lanes(ps: list, budget: int, runs: int) -> list[dict]:
    usual = np.array([p.place(p.usual) for p in ps])
    out = [{"m": "grid", "run": 0, "plan": search.grid(usual, budget)}]
    for r in range(runs):
        plan = search.random(len(ps), budget, r)
        out += [{"m": "random", "run": r, "plan": plan}, {"m": "bayes", "run": r, "plan": plan[: search.first(len(ps))]}]
    for n, a in enumerate(out):
        a |= {"n": n, "X": [], "y": [], "rng": np.random.default_rng(50 + a["run"]), "size": len(a["plan"]) if a["m"] == "grid" else budget}
    return out


def drive(bench: Bench, ps: list, field: list[dict], seen: Callable[[dict], None], stop: Callable[[], bool], workers: int) -> list[dict]:
    """The lane with the fewest finished trials always moves next, so all searches advance side by side."""
    todo: PriorityQueue = PriorityQueue()
    for a in field:
        todo.put((0, a["n"]))
    trials, lock, left = [], threading.Lock(), [sum(a["size"] for a in field)]

    def work() -> None:
        with threadpool_limits(1):  # one core per trial, so the measured seconds are comparable
            while True:
                i, n = todo.get()
                if n < 0:
                    return
                try:
                    a, think = field[n], 0.0
                    if stop():
                        raise InterruptedError
                    if i < len(a["plan"]):
                        u = a["plan"][i]
                    else:
                        t = time.thread_time()
                        worst = np.nanmax(a["y"]) if np.isfinite(a["y"]).any() else 1.0
                        u = search.propose(np.array(a["X"]), np.nan_to_num(np.array(a["y"]), nan=worst), a["rng"], lambda q: snap(ps, q))
                        think = time.thread_time() - t
                    v = values(ps, u)
                    got = bench.measure(v)
                    a["X"].append(snap(ps, u))
                    a["y"].append(got["loss"])
                    with lock:
                        one = {"id": len(trials) + 1, "m": a["m"], "run": a["run"], "i": i + 1, "v": v, "u": [round(float(x), 4) for x in a["X"][-1]], "think": think, **got}
                        trials.append(one)
                        seen(one)
                        left[0] -= 1
                        over = left[0] == 0
                    if i + 1 < a["size"]:
                        todo.put((i + 1, n))
                    if over:
                        for _ in range(workers):
                            todo.put((10**6, -1))
                except BaseException:
                    for _ in range(workers):
                        todo.put((-1, -1))
                    raise

    with ThreadPoolExecutor(workers) as pool:
        jobs = [pool.submit(work) for _ in range(workers)]
        problems = [j.exception() for j in jobs]
    for e in problems:
        if e:
            raise e
    return trials


def maps(ps: list, trials: list[dict]) -> dict:
    """What the settings do, learned from all trials: a small forest predicts the loss from the settings."""
    from sklearn.ensemble import RandomForestRegressor

    X, y = np.array([t["u"] for t in trials]), np.array([t["loss"] for t in trials])
    top = np.quantile(y, 0.9)
    f = RandomForestRegressor(300, min_samples_leaf=2, max_features=0.7, random_state=0).fit(X, np.minimum(y, top))
    base = np.random.default_rng(0).random((400, len(ps)))
    steps = np.linspace(0, 1, 21)

    def mean_at(at: dict[int, float]) -> float:
        Q = base.copy()
        for j, v in at.items():
            Q[:, j] = v
        return float(f.predict(Q).mean())

    total = float(f.predict(base).var()) or 1.0
    lines = [[mean_at({j: s}) for s in steps] for j in range(len(ps))]
    share = [float(np.var(v)) / total for v in lines]
    a, b = np.argsort(share)[::-1][:2]
    cells = np.linspace(0.04, 0.96, 13)
    return {
        "share": share, "steps": [[p.value(s) for s in steps] for p in ps], "lines": lines, "pair": [int(a), int(b)],
        "ticks": [[ps[j].value(c) for c in cells] for j in (a, b)], "heat": [[mean_at({a: x, b: z}) for x in cells] for z in cells],
    }  # fmt: skip


def boot(metric: str, y: np.ndarray, a: np.ndarray, b: np.ndarray, rounds: int = 1000) -> dict:
    """How much better b is than a on the test rows, with a 95% range from redrawn rows."""
    rng, n = np.random.default_rng(0), len(y)
    if metric == "auc":
        draws = []
        for _ in range(300):
            i = rng.integers(0, n, n)
            draws.append(loss(metric, y[i], a[i]) - loss(metric, y[i], b[i]))
    else:
        ea, eb = each(metric, y, a), each(metric, y, b)
        root = np.sqrt if metric == "rmse" else (lambda v: v)
        draws = [root(ea[i].mean()) - root(eb[i].mean()) for i in (rng.integers(0, n, n) for _ in range(rounds))]
    return {"gain": loss(metric, y, a) - loss(metric, y, b), "low": float(np.quantile(draws, 0.025)), "high": float(np.quantile(draws, 0.975))}


def summarize(trials: list[dict], budget: int, grid_size: int) -> dict:
    """Curves and efficiency. 0% is a single random guess, 100% is the best that anybody found."""
    of = {m: [t for t in trials if t["m"] == m] for m in METHODS}
    runs = sorted({t["run"] for t in of["random"]})
    pool = np.array([t["loss"] for t in of["random"]])
    flat = np.array([t["loss"] for t in of["grid"]])
    guess, best = float(np.median(pool)), min(t["loss"] for t in trials)
    ahead = lambda v: max(0.0, (guess - v) / (guess - best)) if guess > best else 1.0  # noqa: E731
    path = {m: {r: np.minimum.accumulate([t["loss"] for t in sorted(of[m], key=lambda t: t["i"]) if t["run"] == r]) for r in runs} for m in ("random", "bayes")}
    B = np.array([path["bayes"][r] for r in runs])
    curves = {
        "grid": curve_of_pool(flat, grid_size),
        "random": curve_of_pool(pool, budget),
        "bayes": [{"mid": float(c.mean()), "low": float(c.min()), "high": float(c.max())} for c in B.T],
    }
    out = {}
    for m in METHODS:
        reach = [ahead(c["mid"]) for c in curves[m]]
        padded = reach + [reach[-1]] * (budget - len(reach))  # a finished grid waits for the others
        sec = [t["sec"] for t in of[m]]
        think = [t["think"] for t in of[m]]
        out[m] = {
            "curve": [{**c, "reach": a} for c, a in zip(curves[m], reach, strict=True)], "trials": len(curves[m]), "final": curves[m][-1]["mid"], "reach": reach[-1], "area": float(np.mean(padded)),
            "to80": next((i + 1 for i, a in enumerate(reach) if a >= 0.8), None), "to90": next((i + 1 for i, a in enumerate(reach) if a >= 0.9), None), "sec": float(np.mean(sec)), "think": float(np.sum(think) / max(1, len(runs) if m == "bayes" else 1)),
            "seconds": float((np.sum(sec) + np.sum(think)) / (1 if m == "grid" else len(runs))),
        }  # fmt: skip
    ends = B[:, -1]
    half = max(1, budget // 2)
    return {
        "guess": guess, "best": best, "methods": out, "paths": {m: [p.tolist() for p in path[m].values()] for m in path},
        "duel": {"wins": float(np.mean([beats(pool, budget, e) for e in ends])), "wins_half": float(np.mean([beats(pool, half, e) for e in B[:, half - 1]])), "half": half, "needed": needed(pool, float(ends.mean())), "pool": len(pool),
                 "grid_wins": float(beats(pool, grid_size, float(flat.min()))), "ends": ends.tolist()},
    }  # fmt: skip


def run(d: pd.DataFrame, s: dict, tell: Callable[[int, str], None] = lambda p, t: None, seen: Callable[[dict], None] = lambda t: None, stop: Callable[[], bool] = lambda: False) -> tuple[dict, Kept, np.ndarray]:
    tell(1, "Splitting the rows")
    size = SIZES[s.get("size", "normal")]
    budget, runs, model, metric = s.get("budget") or size["budget"], s.get("runs") or size["runs"], s["model"], s["metric"]
    tb = split(d, s["target"], s.get("time"), s.get("leave", []))
    if tb.task not in METRICS[metric]["tasks"]:
        raise DataError(f"{METRICS[metric]['label']} does not fit this target. Choose another measure.")
    ps, notes = space(model, s.get("ranges")), list(tb.notes)
    enc = Encoder().fit(tb.X[: tb.train])
    notes += [f"“{c}” is not used: {why}." for c, why in enc.dropped]
    Z, y, Zt, yt = enc.transform(tb.X[: tb.train]), tb.y[: tb.train], enc.transform(tb.X[tb.train :]), tb.y[tb.train :]
    rows = size["rows"]
    if len(Z) > rows:  # the newest rows, or a random part; the final models learn from all
        Zs, ys = (Z[-rows:], y[-rows:])
        notes.append(f"Every trial uses {rows:,} of the {len(Z):,} training rows. The winners are trained again on all of them.")
    else:
        Zs, ys = Z, y
    bench = Bench(model, tb.task, metric, Zs, ys, tb.by_time)
    field = lanes(ps, budget, runs)
    total, done = sum(a["size"] for a in field), [0]

    def count(t: dict) -> None:
        done[0] += 1
        seen(t)
        if done[0] % 4 == 0 or done[0] == total:
            tell(2 + round(80 * done[0] / total), f"{done[0]} of {total} trials")

    trials = drive(bench, ps, field, count, stop, max(1, min(8, os.cpu_count() or 1)))
    good = [t["loss"] for t in trials if np.isfinite(t["loss"])]
    if len(good) < 0.3 * len(trials):
        raise DataError("Most settings broke the model. Try another model, or narrower ranges.")
    for t in trials:
        t["broken"] = not np.isfinite(t["loss"])
        t["loss"], t["sd"] = (max(good), 0.0) if t["broken"] else (t["loss"], t["sd"])
    trials.sort(key=lambda t: t["id"])

    tell(84, "Testing the winners on untouched rows")
    with threadpool_limits(1):
        from .space import usual

        plain = usual_values(model, usual(model))
        start = bench._measure(plain)
        m0, c0, s0 = bench.fit(plain, Z, y)
        p0 = output(m0, Zt, tb.task, c0, s0)
        tests, champion = {m: [] for m in METHODS}, None
        lead = min(trials, key=lambda t: (t["loss"], t["id"]))
        for m in METHODS:
            for r in sorted({t["run"] for t in trials if t["m"] == m}):
                if stop():
                    raise InterruptedError
                w = min((t for t in trials if t["m"] == m and t["run"] == r), key=lambda t: t["loss"])
                f, c, sp = bench.fit(w["v"], Z, y)
                p = output(f, Zt, tb.task, c, sp)
                tests[m].append({"trial": w["id"], "run": r, "promised": w["loss"], "test": loss(metric, yt, p)})
                if w["v"] == lead["v"] and champion is None:
                    champion = (f, c, sp, p)
    f, c, sp, p = champion
    tell(95, "Learning what every setting does")
    info = summarize(trials, budget, len(field[0]["plan"]))
    levels = [len(set(np.round(field[0]["plan"][:, j], 6))) for j in range(len(ps))]
    result = {
        "target": s["target"], "task": tb.task, "classes": tb.classes, "metric": metric, "metric_label": METRICS[metric]["label"], "model": model, "model_label": MODELS[model], "time": s.get("time") if tb.by_time else None,
        "by_time": tb.by_time, "rows": {"race": int(tb.train), "trial": int(len(Zs)), "test": int(len(yt))}, "inputs": len(enc.columns), "budget": budget, "runs": runs, "first": search.first(len(ps)),
        "params": [{"name": q.name, "label": q.label, "low": q.low, "high": q.high, "log": q.log, "whole": q.whole, "about": q.about, "levels": n, "usual": plain[q.name]} for q, n in zip(ps, levels, strict=True)],
        "trials": [{**t, "loss": round(t["loss"], 6), "sd": round(t["sd"], 6), "sec": round(t["sec"], 4), "think": round(t["think"], 4)} for t in trials], **info,
        "start": {"loss": start["loss"], "test": loss(metric, yt, p0), "v": plain}, "tests": tests, "champion": {"trial": lead["id"], "m": lead["m"], "v": lead["v"], "loss": lead["loss"], "test": loss(metric, yt, p), "against": boot(metric, yt, p0, p)},
        "maps": maps(ps, trials), "notes": notes,
    }  # fmt: skip
    tell(99, "Saving")
    return result, Kept(enc, f, tb.task, tb.classes, c, sp), tb.order[tb.train :]


def usual_values(model: str, extra: dict) -> dict:
    """The defaults of scikit-learn, by name."""
    from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
    from sklearn.neural_network import MLPClassifier

    if model == "boost":
        p = HistGradientBoostingClassifier().get_params()
        return {q: p[q] for q in ("learning_rate", "max_iter", "max_leaf_nodes", "min_samples_leaf", "l2_regularization")}
    if model == "forest":
        p = RandomForestClassifier().get_params()
        return {q: p[q] for q in ("max_features", "min_samples_leaf", "max_depth", "max_samples")}
    p = MLPClassifier().get_params()
    return {"learning_rate_init": p["learning_rate_init"], **extra, "alpha": p["alpha"], "batch_size": 200}
