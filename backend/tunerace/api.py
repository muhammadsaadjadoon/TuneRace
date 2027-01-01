"""HTTP API and hosting for the web app."""

from __future__ import annotations

import base64
import binascii
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import pandas as pd
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, select, update

from . import __version__, jobs, live
from .config import FRONTEND_DIST, MAX_UPLOAD_MB, SAMPLES
from .db import Dataset, Delivery, Login, Notice, Race, User
from .engine.codegen import write_script
from .engine.data import DataError, describe, read_table, split, tidy
from .engine.measure import METRICS
from .engine.space import MODELS, SPACES, space
from .security import Db, KeyUser, Me, check_password, cleared, failed, hash_password, new_key, optional_user, same_site, sign_in, sign_out, slow_down

SAMPLE_INFO = {
    "houses": {"title": "House prices", "about": "What is a house worth?", "text": "20,640 districts of California in 1990.", "rows": 20_640, "source": "Real, US census", "metric": "rmse", "model": "boost"},
    "refunds": {"title": "Refunds", "about": "Will the bank give money back?", "text": "Complaints about banks. The newest ones are the final test.", "rows": 24_000, "source": "Real, Consumer Financial Protection Bureau", "metric": "logloss", "model": "forest"},
    "deposits": {"title": "Deposits", "about": "Will the customer open a deposit?", "text": "Phone calls of a bank in Portugal.", "rows": 16_000, "source": "Real, UCI Machine Learning Repository", "metric": "logloss", "model": "net"},
}  # fmt: skip


@asynccontextmanager
async def lifespan(_: FastAPI):
    jobs.tidy_up()
    jobs.open_pool()
    yield
    jobs.close_pool()


app = FastAPI(title="TuneRace API", version=__version__, lifespan=lifespan, dependencies=[Depends(same_site)])


@app.exception_handler(DataError)
def data_error(_: Request, e: DataError) -> JSONResponse:
    return JSONResponse({"detail": str(e)}, 422)


# Accounts ------------------------------------------------------------------

Name = Annotated[str, Field(min_length=1, max_length=80)]
Password = Annotated[str, Field(min_length=8, max_length=200)]


class Clean(BaseModel):
    @field_validator("name", "role", mode="before", check_fields=False)
    @classmethod
    def trim(cls, v: object) -> object:
        return v.strip() if isinstance(v, str) else v


class Register(Clean):
    name: Name
    email: EmailStr
    password: Password


class SignIn(BaseModel):
    email: Annotated[str, Field(max_length=254)]
    password: Annotated[str, Field(max_length=200)]


class ProfileChange(Clean):
    name: Name | None = None
    role: Annotated[str, Field(max_length=80)] | None = None
    avatar: Annotated[str, Field(max_length=700_000)] | None = None


class PasswordChange(BaseModel):
    current: Annotated[str, Field(max_length=200)]
    new: Password


class Confirm(BaseModel):
    password: Annotated[str, Field(max_length=200)] = ""


def me_view(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "avatar": u.avatar, "guest": u.is_guest, "key": u.key_end, "since": u.created.isoformat() + "Z"}


@app.get("/api/me")
def me(user: Annotated[User | None, Depends(optional_user)]) -> dict:
    return {"user": me_view(user) if user else None}


@app.post("/api/auth/register", status_code=201)
def register(body: Register, response: Response, db: Db, user: Annotated[User | None, Depends(optional_user)]) -> dict:
    """Create an account. A guest keeps their work: the guest becomes the account."""
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    if user and user.is_guest:
        user.name, user.email, user.password, user.is_guest = body.name, email, hash_password(body.password), False
        db.commit()
        return {"user": me_view(user)}
    user = User(name=body.name, email=email, password=hash_password(body.password))
    db.add(user)
    db.commit()
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/login")
def login(body: SignIn, response: Response, db: Db) -> dict:
    email = body.email.strip().lower()
    slow_down(email)
    user = db.scalar(select(User).where(User.email == email))
    if not check_password(body.password, user.password if user else None):
        failed(email)
        raise HTTPException(401, "Email or password is not correct.")
    cleared(email)
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/guest", status_code=201)
def guest(response: Response, db: Db) -> dict:
    user = User(name="Guest", is_guest=True)
    db.add(user)
    db.commit()
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/logout", status_code=204)
def logout(request: Request, response: Response, db: Db) -> None:
    sign_out(db, request, response)


@app.patch("/api/me")
def change_profile(body: ProfileChange, user: Me, db: Db) -> dict:
    if body.name is not None:
        user.name = body.name
    if body.role is not None:
        user.role = body.role
    if body.avatar is not None:
        user.avatar = _picture(body.avatar) if body.avatar else None
    db.commit()
    return {"user": me_view(user)}


def _picture(url: str) -> str:
    m = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", url)
    try:
        raw = base64.b64decode(m[2], validate=True) if m else b""
    except binascii.Error:
        raw = b""
    start = {b"\x89PNG": "png", b"\xff\xd8\xff": "jpeg", b"RIFF": "webp"}
    if not m or not any(raw.startswith(k) and v == m[1] for k, v in start.items()):
        raise HTTPException(422, "Choose a PNG, JPG or WebP picture.")
    return url


@app.post("/api/me/password", status_code=204)
def change_password(body: PasswordChange, user: Me, db: Db, request: Request, response: Response) -> None:
    """Change the password and sign out every other device."""
    key = f"password:{user.id}"
    slow_down(key)
    if not check_password(body.current, user.password):
        failed(key)
        raise HTTPException(422, "The current password is not correct.")
    user.password = hash_password(body.new)
    db.query(Login).filter(Login.user_id == user.id).delete()
    db.commit()
    sign_in(db, user, response)


@app.post("/api/me/delete", status_code=204)
def delete_account(body: Confirm, user: Me, db: Db, response: Response) -> None:
    key = f"password:{user.id}"
    slow_down(key)
    if not user.is_guest and not check_password(body.password, user.password):
        failed(key)
        raise HTTPException(422, "The password is not correct.")
    for d in db.scalars(select(Dataset.id).where(Dataset.user_id == user.id)):
        jobs.drop_dataset(d)
    for p in db.scalars(select(Race.id).where(Race.user_id == user.id)):
        jobs.drop_model(p)
    db.delete(user)
    db.commit()
    response.delete_cookie("tunerace_session", path="/")


@app.post("/api/me/key")
def make_key(user: Me, db: Db) -> dict:
    """The key is shown once. Only its hash is stored, and an older key stops working."""
    key, user.key_hash = new_key()
    user.key_end = key[-4:]
    db.commit()
    return {"key": key, "user": me_view(user)}


@app.delete("/api/me/key")
def drop_key(user: Me, db: Db) -> dict:
    user.key_hash = user.key_end = None
    db.commit()
    return {"user": me_view(user)}


# Data ----------------------------------------------------------------------


def _upload(file: UploadFile) -> tuple[str, bytes]:
    raw = file.file.read(MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if len(raw) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"The file is larger than {MAX_UPLOAD_MB} MB. Keep the newest rows.")
    return Path(file.filename or "data.csv").name[:200], raw


def _store(db: Db, user: User, name: str, d: pd.DataFrame) -> dict:
    if len(d) < 400:
        raise DataError(f"The file has {len(d)} rows. At least 400 are needed.")
    info = describe(d)
    row = Dataset(id=jobs.new_id(), user_id=user.id, name=name, rows=len(d), info=info)
    d.to_parquet(jobs.file_of(row.id), index=False)
    db.add(row)
    db.commit()
    return {"id": row.id, "name": row.name, **info}


@app.get("/api/samples")
def samples() -> list[dict]:
    return [{"id": k, **v} for k, v in SAMPLE_INFO.items()]


@app.post("/api/datasets/sample/{name}", status_code=201)
def use_sample(name: Literal["houses", "refunds", "deposits"], user: Me, db: Db) -> dict:
    return _store(db, user, f"{name}.parquet", tidy(pd.read_parquet(SAMPLES / f"{name}.parquet")))


@app.post("/api/datasets", status_code=201)
def upload(file: Annotated[UploadFile, File()], user: Me, db: Db) -> dict:
    name, raw = _upload(file)
    return _store(db, user, name, read_table(name, raw))


# Races ---------------------------------------------------------------------


@app.get("/api/options")
def options() -> dict:
    """The models with their settings, and the measures."""
    return {
        "models": [{"id": m, "label": MODELS[m], "params": [{"name": p.name, "label": p.label, "low": p.low, "high": p.high, "log": p.log, "whole": p.whole, "about": p.about} for p in ps]} for m, ps in SPACES.items()],
        "metrics": [{"id": k, "label": v["label"], "tasks": v["tasks"]} for k, v in METRICS.items()],
    }


class NewRace(Clean):
    dataset_id: str
    name: Annotated[str, Field(min_length=1, max_length=120)]
    target: str
    model: Literal["boost", "forest", "net"]
    metric: Literal["logloss", "auc", "error", "rmse", "mae"]
    time: str | None = None
    leave: Annotated[list[str], Field(max_length=200)] = []
    size: Literal["quick", "normal", "thorough"] = "normal"
    ranges: Annotated[dict[str, tuple[float, float]], Field(max_length=10)] = {}


class Rename(Clean):
    name: Annotated[str, Field(min_length=1, max_length=120)]


def _own(db: Db, user: User, race_id: str) -> Race:
    a = db.get(Race, race_id)
    if not a or a.user_id != user.id:
        raise HTTPException(404, "This race does not exist.")
    return a


def _done(db: Db, user: User, race_id: str) -> Race:
    a = _own(db, user, race_id)
    if a.status != "done":
        raise HTTPException(409, "This race is not finished.")
    return a


def _card(a: Race, file: str, used: int) -> dict:
    return {
        "id": a.id, "name": a.name, "file": file, "status": a.status, "progress": a.progress, "step": a.step, "summary": a.summary, "model": MODELS[a.setup["model"]], "target": a.setup["target"], "used": used, "created": a.created.isoformat() + "Z",
    }  # fmt: skip


def _one(db: Db, a: Race) -> dict:
    used = db.scalar(select(func.coalesce(func.sum(Delivery.rows), 0)).where(Delivery.race_id == a.id))
    return _card(a, db.get(Dataset, a.dataset_id).name, used)


@app.post("/api/races", status_code=201)
def new_race(body: NewRace, user: Me, db: Db) -> dict:
    d = db.get(Dataset, body.dataset_id)
    if not d or d.user_id != user.id:
        raise HTTPException(404, "Upload the file again. It is no longer here.")
    setup = body.model_dump(exclude={"dataset_id", "name"}) | {"time": body.time or None, "ranges": {k: list(v) for k, v in body.ranges.items()}}
    # problems in the setup are reported at once, before the long run starts
    t = split(jobs.load(d.id), body.target, setup["time"], body.leave)
    if t.task not in METRICS[body.metric]["tasks"]:
        raise DataError(f"{METRICS[body.metric]['label']} does not fit this target. Choose another measure.")
    space(body.model, setup["ranges"])
    a = Race(id=jobs.new_id(), user_id=user.id, dataset_id=d.id, name=body.name, setup=setup)
    db.add(a)
    db.commit()
    jobs.start(a.id)
    return _one(db, a)


def _all(db: Db, user: User) -> list[dict]:
    used = dict(db.execute(select(Delivery.race_id, func.sum(Delivery.rows)).group_by(Delivery.race_id)).all())
    found = db.execute(select(Race, Dataset.name).join(Dataset, Dataset.id == Race.dataset_id).where(Race.user_id == user.id).order_by(Race.created.desc())).all()
    return [_card(a, f, int(used.get(a.id, 0))) for a, f in found]


@app.get("/api/races")
def races(user: Me, db: Db) -> list[dict]:
    return _all(db, user)


@app.get("/api/races/{race_id}")
def race(race_id: str, user: Me, db: Db) -> dict:
    a = _own(db, user, race_id)
    return {**_one(db, a), "setup": a.setup, "result": a.result if a.status == "done" else None}


@app.get("/api/races/{race_id}/live")
def live_race(race_id: str, user: Me, db: Db, after: int = 0) -> dict:
    """New trials since the last look."""
    a = _own(db, user, race_id)
    found = jobs.LIVE.get(race_id, [])[max(0, after) :]
    return {"status": a.status, "progress": a.progress, "step": a.step, "trials": [{k: (None if isinstance(t[k], float) and t[k] != t[k] else t[k]) for k in ("id", "m", "run", "i", "loss", "sec", "v")} for t in found]}


@app.patch("/api/races/{race_id}")
def rename_race(race_id: str, body: Rename, user: Me, db: Db) -> dict:
    a = _own(db, user, race_id)
    a.name = body.name
    db.commit()
    return _one(db, a)


@app.post("/api/races/{race_id}/stop", status_code=204)
def stop_race(race_id: str, user: Me, db: Db) -> None:
    if _own(db, user, race_id).status == "running":
        jobs.stop(race_id)


@app.post("/api/races/{race_id}/rerun")
def rerun(race_id: str, user: Me, db: Db) -> dict:
    a = _own(db, user, race_id)
    if a.status == "running":
        raise HTTPException(409, "This race is already running.")
    a.status, a.progress, a.step = "running", 0, "Waiting to start"
    db.commit()
    jobs.start(a.id)
    return _one(db, a)


@app.delete("/api/races/{race_id}", status_code=204)
def delete_race(race_id: str, user: Me, db: Db) -> None:
    a = _own(db, user, race_id)
    if a.status == "running":
        jobs.stop(race_id)
    dataset_id = a.dataset_id
    jobs.drop_model(race_id)
    db.delete(a)
    db.flush()
    if not db.scalar(select(func.count()).select_from(Race).where(Race.dataset_id == dataset_id)):
        db.delete(db.get(Dataset, dataset_id))
        jobs.drop_dataset(dataset_id)
    db.commit()


def _file(text: str, name: str, kind: str) -> PlainTextResponse:
    safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", name).strip("_") or "file"
    return PlainTextResponse(text, media_type=kind, headers={"Content-Disposition": f'attachment; filename="{safe}"'})


@app.get("/api/races/{race_id}/tuned_model.py")
def script(race_id: str, user: Me, db: Db) -> PlainTextResponse:
    a = _done(db, user, race_id)
    e = jobs.kept(a.id)[0].encoder
    return _file(write_script(a.result, [n[0] for n in e.numbers], [t[0] for t in e.texts], db.get(Dataset, a.dataset_id).name), "tuned_model.py", "text/x-python; charset=utf-8")


@app.get("/api/races/{race_id}/data.csv")
def data_csv(race_id: str, user: Me, db: Db) -> PlainTextResponse:
    a = _own(db, user, race_id)
    return _file(jobs.load(a.dataset_id).to_csv(index=False), f"{a.name}.csv", "text/csv; charset=utf-8")


@app.get("/api/races/{race_id}/trials.csv")
def trials_csv(race_id: str, user: Me, db: Db) -> PlainTextResponse:
    a = _done(db, user, race_id)
    r = a.result
    rows = [{"trial": t["id"], "search": t["m"], "run": t["run"] + 1, "step": t["i"], **t["v"], r["metric"]: t["loss"], "spread": t["sd"], "seconds": t["sec"], "seconds_thinking": t["think"]} for t in r["trials"]]
    return _file(pd.DataFrame(rows).to_csv(index=False), f"{a.name}_trials.csv", "text/csv; charset=utf-8")


# The winner at work --------------------------------------------------------


def _delivery(b: Delivery, race: str) -> dict:
    return {"id": b.id, "race_id": b.race_id, "race": race, "source": b.source, "name": b.name, "rows": b.rows, "info": b.info, "created": b.created.isoformat() + "Z"}


def _own_delivery(db: Db, user: User, delivery_id: int) -> tuple[Delivery, Race]:
    b = db.get(Delivery, delivery_id)
    if not b:
        raise HTTPException(404, "This delivery does not exist.")
    return b, _own(db, user, b.race_id)


@app.get("/api/deliveries")
def deliveries(user: Me, db: Db, race: str | None = None, take: int = 50) -> list[dict]:
    q = select(Delivery, Race.name).join(Race, Race.id == Delivery.race_id).where(Race.user_id == user.id)
    if race:
        q = q.where(Delivery.race_id == race)
    return [_delivery(b, n) for b, n in db.execute(q.order_by(Delivery.id.desc()).limit(min(max(1, take), 200)))]


@app.get("/api/deliveries/{delivery_id}")
def delivery(delivery_id: int, user: Me, db: Db, skip: int = 0, take: int = 50) -> dict:
    b, a = _own_delivery(db, user, delivery_id)
    d = pd.read_parquet(jobs.rows_of(b.file)).iloc[max(0, skip) :][: min(max(1, take), 200)]
    return {**_delivery(b, a.name), "target": a.setup["target"], "columns": list(d.columns), "rows_shown": [[None if pd.isna(v) else v for v in r] for r in d.astype(object).itertuples(index=False, name=None)]}


@app.get("/api/deliveries/{delivery_id}/rows.csv")
def delivery_csv(delivery_id: int, user: Me, db: Db) -> PlainTextResponse:
    b, a = _own_delivery(db, user, delivery_id)
    d = pd.read_parquet(jobs.rows_of(b.file))
    return _file(d.map(_safe_cell).to_csv(index=False), f"{a.name}_{b.id}.csv", "text/csv; charset=utf-8")


def _safe_cell(v: object) -> object:
    """Text that starts like a formula would be run by Excel. Negative numbers stay as they are."""
    return "'" + v if isinstance(v, str) and v[:1] in "=+-@" and not re.fullmatch(r"[-+]?[0-9.]+(e[-+]?[0-9]+)?", v, re.I) else v


@app.delete("/api/deliveries/{delivery_id}", status_code=204)
def delete_delivery(delivery_id: int, user: Me, db: Db) -> None:
    b, _ = _own_delivery(db, user, delivery_id)
    jobs.rows_of(b.file).unlink(missing_ok=True)
    db.delete(b)
    db.commit()


@app.post("/api/races/{race_id}/score", status_code=201)
def score_file(race_id: str, file: Annotated[UploadFile, File()], user: Me, db: Db) -> dict:
    a = _done(db, user, race_id)
    name, raw = _upload(file)
    return _delivery(live.score(db, a, read_table(name, raw), "file", name)[0], a.name)


@app.post("/api/races/{race_id}/example", status_code=201)
def score_example(race_id: str, user: Me, db: Db) -> dict:
    a = _done(db, user, race_id)
    return _delivery(live.example(db, a), a.name)


@app.get("/api/races/{race_id}/form")
def form(race_id: str, user: Me, db: Db) -> list[dict]:
    return live.form(_done(db, user, race_id))


class OneCase(BaseModel):
    values: Annotated[dict[str, str | float | None], Field(max_length=200)]


@app.post("/api/races/{race_id}/one")
def score_one(race_id: str, body: OneCase, user: Me, db: Db) -> dict:
    """One row from the form. Nothing is stored."""
    a = _done(db, user, race_id)
    k, _ = jobs.kept(a.id)
    d = tidy(pd.DataFrame([body.values]))
    for c in k.encoder.columns:
        if c not in d:
            d[c] = None
    return live.outputs(k, d).iloc[0].to_dict()


class Rows(BaseModel):
    rows: Annotated[list[dict[str, str | float | bool | None]], Field(min_length=1, max_length=5000)]


@app.post("/api/v1/races/{race_id}/score")
def score_api(race_id: str, body: Rows, user: KeyUser, db: Db) -> dict:
    """For other programs: send rows, get predictions back."""
    a = _done(db, user, race_id)
    b, out = live.score(db, a, tidy(pd.DataFrame(body.rows)), "api", "From the API")
    return {"delivery": b.id, "results": out.to_dict("records")}


# Dashboard and notices -----------------------------------------------------


@app.get("/api/overview")
def overview(user: Me, db: Db) -> dict:
    return {"races": _all(db, user), "deliveries": deliveries(user, db, take=5)}


@app.get("/api/notices")
def notices(user: Me, db: Db) -> list[dict]:
    q = select(Notice, Race.name).outerjoin(Race, Race.id == Notice.race_id).where(Notice.user_id == user.id).order_by(Notice.id.desc()).limit(30)
    return [{"id": n.id, "race_id": n.race_id, "race": name, "kind": n.kind, "text": n.text, "seen": n.seen, "created": n.created.isoformat() + "Z"} for n, name in db.execute(q)]


@app.post("/api/notices/seen", status_code=204)
def seen(user: Me, db: Db) -> None:
    db.execute(update(Notice).where(Notice.user_id == user.id).values(seen=True))
    db.commit()


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": __version__}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def no_such_api(path: str) -> None:
    raise HTTPException(404, "Not found")


if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def web_app(path: str) -> FileResponse:
        """Unknown paths open the app, so page links work."""
        f = (FRONTEND_DIST / path).resolve()
        inside = f.is_file() and FRONTEND_DIST.resolve() in f.parents
        return FileResponse(f if inside else FRONTEND_DIST / "index.html")
