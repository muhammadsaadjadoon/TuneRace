import itertools
import math

import numpy as np
import pandas as pd
import pytest
from scipy.stats import norm

from tunerace.engine import search
from tunerace.engine.codegen import write_script
from tunerace.engine.data import DataError, describe, read_table, split, tidy
from tunerace.engine.measure import beats, best_of, curve_of_pool, loss, needed
from tunerace.engine.race import run
from tunerace.engine.space import SPACES, build, snap, space, values


def test_best_of_matches_every_possible_draw():
    pool = np.array([3.0, 1.0, 4.0, 1.5, 9.0, 2.6])
    for k in range(1, 7):
        every = [min(c) for c in itertools.combinations(pool, k)]
        s = np.sort(pool)
        w = best_of(s, k)
        assert w.sum() == pytest.approx(1)
        assert w @ s == pytest.approx(np.mean(every))
        assert beats(pool, k, 1.5) == pytest.approx(np.mean([1.0 if v > 1.5 else 0.5 if v == 1.5 else 0 for v in every]))
    assert needed(pool, 1.0) == 6 and needed(pool, 99) == 1 and needed(pool, 0.5) is None


def test_curve_ends_at_the_best_and_never_rises():
    c = curve_of_pool(np.random.default_rng(0).random(30), 30)
    mid = [p["mid"] for p in c]
    assert all(a >= b - 1e-12 for a, b in itertools.pairwise(mid)) and mid[-1] == pytest.approx(c[-1]["low"]) == pytest.approx(c[-1]["high"])
    assert all(p["low"] <= p["high"] for p in c)


def test_grid_uses_the_budget_and_gives_levels_to_the_first_settings():
    u = np.array([0.5, 0.5, 0.5, 0.5, 0.123])
    g = search.grid(u, 24)
    assert len(g) == 24 and len({tuple(r) for r in g}) == 24
    levels = [len(set(g[:, j])) for j in range(5)]
    assert levels == [3, 2, 2, 2, 1] and set(g[:, 4]) == {0.123}
    for b in range(1, 60):
        assert 1 <= len(search.grid(u[:2], b)) <= b


def test_expected_improvement_is_the_real_average():
    z = np.random.default_rng(1).normal(0.3, 0.7, 400_000)
    assert search.improvement(np.array([0.3]), np.array([0.7]), 0.1)[0] == pytest.approx(np.maximum(0, 0.1 - z).mean(), rel=0.01)
    assert search.ndtr(0.5) == pytest.approx(norm.cdf(0.5))


def test_process_goes_through_the_points_and_is_unsure_far_away():
    X = np.linspace(0, 1, 9)[:, None]
    y = np.sin(6 * X[:, 0])
    p = search.Process().fit(X, y)
    m, sd = p.predict(np.array([[0.5], [0.3125]]))
    assert m == pytest.approx(np.sin(6 * np.array([0.5, 0.3125])), abs=0.06)
    assert p.predict(np.array([[3.0]]))[1][0] > 5 * sd[0]


def test_bayes_needs_fewer_trials_than_random_on_a_smooth_bowl():
    goal = np.array([0.31, 0.72, 0.55])
    f = lambda u: float(((u - goal) ** 2 * [4, 2, 0.3]).sum())  # noqa: E731
    ends = {"bayes": [], "random": []}
    for s in range(5):
        plan = search.random(3, 25, s)
        ends["random"].append(min(map(f, plan)))
        X = list(plan[: search.first(3)])
        rng = np.random.default_rng(s)
        while len(X) < 25:
            X.append(search.propose(np.array(X), np.array([f(u) for u in X]), rng))
        ends["bayes"].append(min(map(f, X)))
    assert np.mean(ends["bayes"]) < 0.25 * np.mean(ends["random"])


def test_one_terrible_trial_does_not_blind_the_search():
    X = np.random.default_rng(0).random((12, 1))
    y = (X[:, 0] - 0.4) ** 2
    y[0] = 1e9
    u = search.propose(X, y, np.random.default_rng(0))
    assert abs(u[0] - 0.4) < 0.15


def test_settings_translate_both_ways():
    for ps in SPACES.values():
        for p in ps:
            assert p.value(0) == pytest.approx(p.low) and p.value(1) == pytest.approx(p.high)
            for u in (0.13, 0.5, 0.91):
                v = p.value(u)
                assert p.value(p.place(v)) == pytest.approx(v, rel=1e-4)
            assert p.low <= p.usual <= p.high
    ps = space("boost", {"learning_rate": [0.01, 0.1]})
    assert values(ps, np.ones(5))["learning_rate"] == pytest.approx(0.1)
    assert snap(ps, snap(ps, np.full(5, 0.37))) == pytest.approx(snap(ps, np.full(5, 0.37)), abs=1e-6)
    for bad in ({"learning_rate": [0.1, 0.01]}, {"max_iter": [20, 10_000]}, {"max_leaf_nodes": [5.1, 5.4]}):
        with pytest.raises(DataError):
            space("boost", bad)


def test_losses():
    y = np.array([0, 0, 1, 1])
    p = np.array([0.1, 0.4, 0.35, 0.8])
    P = np.c_[1 - p, p]
    assert loss("auc", y, P) == pytest.approx(0.25)
    assert loss("logloss", y, P) == pytest.approx(-np.mean(np.log([0.9, 0.6, 0.35, 0.8])))
    assert loss("error", y, P) == 0.25
    assert loss("rmse", np.array([1.0, 3.0]), np.array([2.0, 1.0])) == pytest.approx(math.sqrt(2.5))
    assert loss("mae", np.array([1.0, 3.0]), np.array([2.0, 1.0])) == pytest.approx(1.5)
    assert loss("auc", y, np.full((4, 2), 0.5)) == 0.5


def table(n=900, seed=0):
    g = np.random.default_rng(seed)
    x, k = g.normal(size=(n, 3)), g.choice(["red", "blue", "green"], n)
    z = x[:, 0] - 0.7 * x[:, 1] + (k == "red") * 1.2
    days = pd.date_range("2024-01-01", periods=n, freq="h").strftime("%Y-%m-%d %H:%M")
    return tidy(pd.DataFrame({"day": days, "a": x[:, 0], "b": x[:, 1], "c": x[:, 2], "colour": k, "amount": 10 * z + g.normal(0, 2, n), "class": np.where(z > 1, "high", np.where(z < -0.5, "low", "middle")), "won": np.where(z + g.logistic(size=n) > 0.5, "Yes", "No")}))


def test_roles_are_recognised():
    i = describe(table())
    assert {c["name"]: c["task"] for c in i["columns"]} == {"day": None, "a": "number", "b": "number", "c": "number", "colour": "classes", "amount": "number", "class": "classes", "won": "binary"}
    assert i["suggested"]["time"] == "day"


def test_split_keeps_the_newest_rows_for_the_test():
    t = split(table().sample(frac=1, random_state=1), "won", "day", ["amount", "class"])
    assert t.by_time and t.train == 675 and list(t.X.columns) == ["a", "b", "c", "colour"] and t.classes == ["No", "Yes"]
    d = table().sample(frac=1, random_state=1)
    assert d.loc[t.order[: t.train], "day"].max() < d.loc[t.order[t.train :], "day"].min()


def test_row_numbers_are_no_input():
    t = split(table().assign(nr=np.arange(900.0) + 7), "won", leave=["day"])
    assert "nr" not in t.X and "“nr” is not used: a row number." in t.notes


def test_problems_are_explained():
    d = table()
    with pytest.raises(DataError, match="not in this file"):
        split(d, "nothing")
    with pytest.raises(DataError, match="cannot be predicted"):
        split(d, "day")
    with pytest.raises(DataError, match="At least 400"):
        split(d.head(300), "won")
    rare = d.copy()
    rare.loc[:5, "class"] = "rare"
    with pytest.raises(DataError, match="appears only 6 times"):
        split(rare, "class")
    with pytest.raises(DataError, match="does not fit"):
        run(d, {"target": "won", "model": "boost", "metric": "rmse", "budget": 6, "runs": 2})


def test_own_files_are_read():
    d = read_table("x.csv", "Größe;Ja?\n1,5;ja\n".encode("cp1252") * 2)
    assert list(d.columns) == ["Größe", "Ja?"]


FEW = {"max_iter": [20, 40]}  # keeps the tests quick
SETUPS = [("won", "forest", "logloss", "day", ["amount", "class"]), ("class", "boost", "logloss", None, ["amount", "won"]), ("amount", "net", "rmse", None, ["class", "won"])]


@pytest.mark.parametrize(("target", "model", "metric", "day", "leave"), SETUPS)
def test_a_whole_race(target, model, metric, day, leave):
    seen = []
    s = {"target": target, "model": model, "metric": metric, "time": day, "leave": leave, "budget": 9, "runs": 2, "ranges": FEW if model == "boost" else None}
    r, kept, test = run(table(), s, seen=seen.append)
    grid = r["methods"]["grid"]["trials"]
    assert len(seen) == len(r["trials"]) == grid + 4 * 9 and grid <= 9
    first = r["first"]
    for k in range(2):
        start = [[t["v"] for t in sorted(r["trials"], key=lambda t: t["i"]) if t["m"] == m and t["run"] == k][:first] for m in ("random", "bayes")]
        assert start[0] == start[1]  # both begin with the same settings, so only the later choices differ
    best = min(t["loss"] for t in r["trials"])
    assert best == pytest.approx(r["champion"]["loss"], abs=1e-5) and best == pytest.approx(r["best"], abs=1e-5)
    for m in r["methods"].values():
        assert 0 <= m["area"] <= 1 and m["reach"] <= 1 + 1e-9
        assert all(a["mid"] >= b["mid"] - 1e-12 for a, b in itertools.pairwise(m["curve"]))
    d = table()
    t = split(d, target, day, leave)
    X = d.loc[test].reset_index(drop=True)
    again = loss(metric, t.y[t.train :], kept.scores(X))
    assert again == pytest.approx(r["champion"]["test"], rel=1e-6)
    assert r["champion"]["against"]["gain"] == pytest.approx(r["start"]["test"] - again, rel=1e-5)
    assert len(r["maps"]["share"]) == len(r["params"]) and len(r["maps"]["heat"]) == 13


def test_the_same_race_gives_the_same_result():
    s = {"target": "won", "model": "boost", "metric": "auc", "leave": ["amount", "class"], "budget": 9, "runs": 2, "ranges": FEW}
    a, b = (run(table(), s)[0] for _ in range(2))
    key = lambda r: sorted((t["m"], t["run"], t["i"], t["loss"]) for t in r["trials"])  # noqa: E731
    assert key(a) == key(b) and a["champion"]["test"] == b["champion"]["test"]


def test_a_race_can_be_stopped():
    n = []
    with pytest.raises(InterruptedError):
        run(table(), {"target": "won", "model": "boost", "metric": "auc", "budget": 20, "runs": 3}, seen=n.append, stop=lambda: len(n) >= 5)
    assert len(n) < 12


def test_the_script_repeats_the_result(tmp_path):
    import subprocess
    import sys

    d = table()
    for target, model, metric, day, leave in SETUPS:
        r, kept, _ = run(d, {"target": target, "model": model, "metric": metric, "time": day, "leave": leave, "budget": 6, "runs": 2, "ranges": FEW if model == "boost" else None})
        f, c = tmp_path / "tuned.py", tmp_path / "data.csv"
        f.write_text(write_script(r, [n[0] for n in kept.encoder.numbers], [t[0] for t in kept.encoder.texts], "data.csv"), encoding="utf-8")
        d.to_csv(c, index=False)
        out = subprocess.run([sys.executable, str(f), str(c)], capture_output=True, text=True, check=False)
        assert out.returncode == 0, out.stderr
        value = float(out.stdout.strip().split()[-1])
        assert value == pytest.approx(r["champion"]["test"], rel=0.35)


def test_every_model_can_be_built():
    for m, ps in SPACES.items():
        for task in ("binary", "classes", "number"):
            build(m, task, values(ps, np.full(len(ps), 0.5)))
