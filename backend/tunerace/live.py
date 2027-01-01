"""The winner at work: it scores new rows."""

from __future__ import annotations

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from . import jobs
from .db import Delivery, Race
from .engine.data import DataError, show
from .engine.measure import METRICS, loss
from .engine.race import Kept

MAX_ROWS = 50_000


def outputs(k: Kept, d: pd.DataFrame) -> pd.DataFrame:
    """The prediction, and for classes how sure the model is of each."""
    s = k.scores(d)
    if k.task == "number":
        return pd.DataFrame({"prediction": s.astype(float)})
    out = pd.DataFrame({"prediction": [k.classes[i] for i in s.argmax(1)]})
    if k.task == "binary":
        out[f"chance of {k.classes[1]}"] = s[:, 1].astype(float)
    else:
        for i, c in enumerate(k.classes):
            out[f"chance of {c}"] = s[:, i].astype(float)
    return out


def score(db: Session, a: Race, d: pd.DataFrame, source: str, name: str) -> tuple[Delivery, pd.DataFrame]:
    if not 0 < len(d) <= MAX_ROWS:
        raise DataError(f"Send between 1 and {MAX_ROWS:,} rows at a time.")
    k, _ = jobs.kept(a.id)
    out = outputs(k, d)
    target, info = a.setup["target"], {}
    if target in d:  # the file already holds the truth, so the promise can be checked
        known = d[target].notna().to_numpy()
        truth = d.loc[known, target]
        if k.task == "number":
            y = pd.to_numeric(truth, errors="coerce").to_numpy(float)
            fine = np.isfinite(y)
        else:
            y = truth.map(lambda v: k.classes.index(show(v)) if show(v) in k.classes else -1).to_numpy(int)
            fine = y >= 0
        if fine.sum() >= 30:
            metric = a.setup["metric"]
            info = {"loss": loss(metric, y[fine], k.scores(d)[known][fine]), "known": int(fine.sum()), "metric": METRICS[metric]["label"]}
    if k.task == "number":
        info |= {"mean": float(out.prediction.mean()), "low": float(out.prediction.min()), "high": float(out.prediction.max())}
    else:
        info["counts"] = {str(c): int(n) for c, n in out.prediction.value_counts().items()}
    file = jobs.new_id()
    text = d.map(lambda v: None if v is None or pd.isna(v) else str(v)[:10] if isinstance(v, pd.Timestamp) else show(v) if isinstance(v, float) else str(v)).astype("string")
    pd.concat([out, text.rename(columns={c: f"{c} " for c in d.columns if c in out.columns})], axis=1).to_parquet(jobs.rows_of(file), index=False)
    b = Delivery(race_id=a.id, source=source, name=name[:200], file=file, rows=len(d), info=info)
    db.add(b)
    db.commit()
    return b, out


def example(db: Session, a: Race, size: int = 400) -> Delivery:
    """The next rows of the final test, as if they were new."""
    _, test = jobs.kept(a.id)
    d = jobs.load(a.dataset_id)
    start = a.example_at % len(test)
    part = d.loc[test[start : start + size]].reset_index(drop=True)
    a.example_at = 0 if start + size >= len(test) else start + size
    return score(db, a, part, "example", f"Test rows {start + 1:,} to {start + len(part):,}")[0]


def form(a: Race) -> list[dict]:
    e = jobs.kept(a.id)[0].encoder
    out = [{"name": c, "kind": "number", "value": float(f"{m:.6g}"), "options": []} for c, m, *_ in e.numbers]
    return out + [{"name": c, "kind": "text", "value": e.typical[c], "options": [v for v in lv if v not in ("(other)", "(missing)")]} for c, lv in e.texts]
