"""Races run in the background. Files stay in the storage folder and are removed with their race."""

from __future__ import annotations

import datetime as dt
import logging
import secrets
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sqlalchemy import delete, select, update

from .config import GUEST_DAYS, STORAGE
from .db import Dataset, Delivery, Login, Notice, Race, SessionLocal, User, now
from .engine.data import DataError, tidy
from .engine.race import METHODS, Kept, run

log = logging.getLogger("tunerace")
FILES = STORAGE / "files"
FILES.mkdir(parents=True, exist_ok=True)
_pool: ThreadPoolExecutor | None = None


LIVE: dict[str, list[dict]] = {}  # the trials of running races, for the live page
_stop: set[str] = set()


class Stopped(Exception):
    """The race was deleted while it was running."""


def stop(race_id: str) -> None:
    _stop.add(race_id)


def open_pool() -> None:
    global _pool
    _pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="race")


def close_pool() -> None:
    if _pool:
        _pool.shutdown(wait=False, cancel_futures=True)


def new_id() -> str:
    return secrets.token_hex(8)


def file_of(dataset_id: str) -> Path:
    return FILES / f"{dataset_id}.parquet"


def model_of(race_id: str) -> Path:
    return FILES / f"{race_id}.model"


def rows_of(name: str) -> Path:
    return FILES / f"{name}.rows"


def load(dataset_id: str) -> pd.DataFrame:
    f = file_of(dataset_id)
    if not f.exists():
        raise DataError("The file behind this race is gone. Upload it again.")
    return tidy(pd.read_parquet(f))


@lru_cache(maxsize=4)
def _kept(path: str, stamp: float) -> tuple[Kept, np.ndarray]:
    return joblib.load(path)  # only files that this app wrote itself


def kept(race_id: str) -> tuple[Kept, np.ndarray]:
    """The model in use, and the rows of the final test in their order."""
    f = model_of(race_id)
    if not f.exists():
        raise DataError("The model of this race is gone. Start the race again.")
    try:
        return _kept(str(f), f.stat().st_mtime)
    except Exception as e:  # made by another version of scikit-learn
        raise DataError("The stored model does not fit the installed packages. Start the race again.") from e


def start(race_id: str) -> None:
    assert _pool, "the server has not started"
    _pool.submit(_run, race_id)


def _run(race_id: str) -> None:
    def save(**values) -> None:
        with SessionLocal() as db:
            if not db.execute(update(Race).where(Race.id == race_id).values(**values)).rowcount:
                raise Stopped
            db.commit()

    try:
        with SessionLocal() as db:
            a = db.get(Race, race_id)
            if not a:
                return
            dataset_id, s = a.dataset_id, a.setup
        LIVE[race_id] = []
        r, k, test = run(load(dataset_id), s, lambda p, text: save(progress=p, step=text), LIVE[race_id].append, lambda: race_id in _stop)
        joblib.dump((k, test), model_of(race_id), compress=3)
        m = r["methods"]
        summary = {
            "target": r["target"], "model": r["model_label"], "metric": r["metric_label"], "task": r["task"], "budget": r["budget"], "runs": r["runs"], "trials": len(r["trials"]), "guess": r["guess"], "best": r["best"],
            "reach": {k: [round(c["reach"], 4) for c in m[k]["curve"]] for k in METHODS}, "area": {k: m[k]["area"] for k in METHODS}, "final": {k: m[k]["final"] for k in METHODS}, "needed": r["duel"]["needed"], "pool": r["duel"]["pool"], "wins": r["duel"]["wins"],
            "start": r["start"]["test"], "test": r["champion"]["test"], "against": r["champion"]["against"], "champion": r["champion"]["m"], "seconds": {k: m[k]["seconds"] for k in METHODS},
        }  # fmt: skip
        save(status="done", progress=100, step="Finished", result=r, summary=summary)
        tell(race_id, "done", f"Finished after {len(r['trials'])} trials. {r['metric_label']}: {r['champion']['test']:.4g} on new rows, {r['start']['test']:.4g} with the usual settings.")
    except Stopped:
        model_of(race_id).unlink(missing_ok=True)
    except InterruptedError:
        _fail(race_id, "You stopped this race. Start it again when you are ready.", quiet=True)
    except DataError as e:
        _fail(race_id, str(e)[:300])
    except Exception:
        log.exception("Race %s failed", race_id)
        _fail(race_id, "Something in this file could not be processed. Check the target and time columns, then start the race again.")
    finally:
        LIVE.pop(race_id, None)
        _stop.discard(race_id)


def tell(race_id: str, kind: str, text: str) -> None:
    with SessionLocal() as db:
        a = db.get(Race, race_id)
        if a:
            db.add(Notice(user_id=a.user_id, race_id=a.id, kind=kind, text=text[:300]))
            db.commit()


def _fail(race_id: str, text: str, quiet: bool = False) -> None:
    with SessionLocal() as db:
        db.execute(update(Race).where(Race.id == race_id).values(status="failed", step=text))
        db.commit()
    if not quiet:
        tell(race_id, "failed", text)


def drop_dataset(dataset_id: str) -> None:
    file_of(dataset_id).unlink(missing_ok=True)


def drop_model(race_id: str) -> None:
    """Removes the model and everything it has scored. Call this before the race leaves the database."""
    with SessionLocal() as db:
        for name in db.scalars(select(Delivery.file).where(Delivery.race_id == race_id)):
            rows_of(name).unlink(missing_ok=True)
    model_of(race_id).unlink(missing_ok=True)


def tidy_up() -> None:
    """On start: close interrupted runs, remove old guests, expired logins and unused files."""
    with SessionLocal() as db:
        db.execute(update(Race).where(Race.status == "running").values(status="failed", step="The server stopped during this run. Start it again."))
        db.execute(delete(Login).where(Login.expires < now()))
        db.execute(delete(User).where(User.is_guest, User.created < now() - dt.timedelta(days=GUEST_DAYS)))
        db.execute(delete(Dataset).where(Dataset.id.not_in(select(Race.dataset_id)), Dataset.created < now() - dt.timedelta(days=1)))
        db.commit()
        known = {*(f"{i}.parquet" for i in db.scalars(select(Dataset.id))), *(f"{i}.model" for i in db.scalars(select(Race.id))), *(f"{i}.rows" for i in db.scalars(select(Delivery.file)))}
    for f in FILES.iterdir():
        if f.suffix in {".parquet", ".model", ".rows"} and f.name not in known:
            f.unlink(missing_ok=True)
