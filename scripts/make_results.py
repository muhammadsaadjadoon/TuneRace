"""Races every model on every sample and saves the numbers of docs/REPORT.md. This takes about 40 minutes on two cores.

cd backend && python ../scripts/make_results.py
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import pandas as pd

from tunerace.engine.data import tidy
from tunerace.engine.race import run

TASKS = {
    "houses": {"target": "price_thousand", "metric": "rmse"},
    "deposits": {"target": "subscribed", "metric": "logloss"},
    "refunds": {"target": "money_back", "metric": "logloss", "time": "received"},
}

if __name__ == "__main__":
    out = {}
    for name, task in TASKS.items():
        d = tidy(pd.read_parquet(ROOT / "backend" / "samples" / f"{name}.parquet"))
        for model in ("boost", "forest", "net"):
            r = run(d, {**task, "model": model, "size": "quick", "budget": 24, "runs": 6})[0]
            if name == "houses" and model == "boost":
                (ROOT / "frontend" / "src" / "test").mkdir(parents=True, exist_ok=True)
                (ROOT / "frontend" / "src" / "test" / "race.json").write_text(json.dumps(r, separators=(",", ":")), encoding="utf-8")
            out[f"{name}-{model}"] = {k: v for k, v in r.items() if k not in ("trials", "maps", "paths")}
            print(name, model, {m: round(v["final"], 4) for m, v in r["methods"].items()}, "needed", r["duel"]["needed"], "wins", round(r["duel"]["wins"], 2), flush=True)
            (ROOT / "docs" / "results.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
