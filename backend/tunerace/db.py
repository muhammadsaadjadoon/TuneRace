"""Tables and database session."""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterator

from sqlalchemy import JSON, ForeignKey, String, create_engine, event
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    Session,
    deferred,
    mapped_column,
    sessionmaker,
)

from .config import STORAGE


def now() -> dt.datetime:
    return dt.datetime.now(dt.UTC).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str | None] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    role: Mapped[str] = mapped_column(String(80), default="")
    password: Mapped[str | None] = mapped_column(String(300))
    avatar: Mapped[str | None] = mapped_column(String)
    key_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    key_end: Mapped[str | None] = mapped_column(String(4))
    is_guest: Mapped[bool] = mapped_column(default=False)
    created: Mapped[dt.datetime] = mapped_column(default=now)


class Login(Base):
    __tablename__ = "logins"
    token: Mapped[str] = mapped_column(String(64), primary_key=True)  # SHA-256 of the cookie, never the cookie itself
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires: Mapped[dt.datetime]


class Dataset(Base):
    __tablename__ = "datasets"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    rows: Mapped[int]
    info: Mapped[dict] = mapped_column(JSON)
    created: Mapped[dt.datetime] = mapped_column(default=now)


class Race(Base):
    __tablename__ = "races"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    dataset_id: Mapped[str] = mapped_column(ForeignKey("datasets.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(10), default="running")  # running, done, failed
    progress: Mapped[int] = mapped_column(default=0)
    step: Mapped[str] = mapped_column(String(300), default="Waiting to start")
    setup: Mapped[dict] = mapped_column(JSON)
    summary: Mapped[dict | None] = mapped_column(JSON)
    result: Mapped[dict | None] = deferred(mapped_column(JSON))
    example_at: Mapped[int] = mapped_column(default=0)
    created: Mapped[dt.datetime] = mapped_column(default=now)


class Delivery(Base):
    """New rows that the winner has scored. The rows themselves are in a file."""

    __tablename__ = "deliveries"
    id: Mapped[int] = mapped_column(primary_key=True)
    race_id: Mapped[str] = mapped_column(ForeignKey("races.id", ondelete="CASCADE"), index=True)
    source: Mapped[str] = mapped_column(String(10))  # file, example, api
    name: Mapped[str] = mapped_column(String(200))
    file: Mapped[str] = mapped_column(String(32))
    rows: Mapped[int]
    info: Mapped[dict] = mapped_column(JSON)
    created: Mapped[dt.datetime] = mapped_column(default=now)


class Notice(Base):
    __tablename__ = "notices"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    race_id: Mapped[str | None] = mapped_column(ForeignKey("races.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(10))  # done, failed
    text: Mapped[str] = mapped_column(String(300))
    seen: Mapped[bool] = mapped_column(default=False)
    created: Mapped[dt.datetime] = mapped_column(default=now)


STORAGE.mkdir(parents=True, exist_ok=True)
engine = create_engine(f"sqlite:///{STORAGE / 'tunerace.db'}", connect_args={"check_same_thread": False, "timeout": 30})


@event.listens_for(engine, "connect")
def _pragmas(conn, _) -> None:
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA journal_mode=WAL")


SessionLocal = sessionmaker(engine, expire_on_commit=False)
Base.metadata.create_all(engine)


def get_db() -> Iterator[Session]:
    with SessionLocal() as s:
        yield s
