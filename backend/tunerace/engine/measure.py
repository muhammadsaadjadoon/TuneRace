"""Losses, and the arithmetic of 'best after k trials'."""

from __future__ import annotations

import numpy as np

METRICS = {
    "logloss": {"label": "Log loss", "tasks": ["binary", "classes"], "digits": 4},
    "auc": {"label": "1 − AUC", "tasks": ["binary"], "digits": 4},
    "error": {"label": "Error rate", "tasks": ["binary", "classes"], "digits": 4},
    "rmse": {"label": "RMSE", "tasks": ["number"], "digits": 4},
    "mae": {"label": "Mean absolute error", "tasks": ["number"], "digits": 4},
}


def each(metric: str, y: np.ndarray, p: np.ndarray) -> np.ndarray:
    """The loss of every single row. AUC has none."""
    if metric == "logloss":
        return -np.log(np.clip(p[np.arange(len(y)), y], 1e-7, 1))
    if metric == "error":
        return (p.argmax(1) != y).astype(float)
    return (y - p) ** 2 if metric == "rmse" else np.abs(y - p)


def auc(y: np.ndarray, s: np.ndarray) -> float:
    """Chance that a case with the event gets a higher score than one without."""
    v, i, c = np.unique(s, return_inverse=True, return_counts=True)
    rank = (np.cumsum(c) - (c - 1) / 2)[i]
    a = int(y.sum())
    b = len(y) - a
    return float((rank[y == 1].sum() - a * (a + 1) / 2) / (a * b)) if a and b else 0.5


def loss(metric: str, y: np.ndarray, p: np.ndarray) -> float:
    if metric == "auc":
        return 1 - auc(y, p[:, 1])
    v = float(each(metric, y, p).mean())
    return v**0.5 if metric == "rmse" else v


def best_of(pool: np.ndarray, k: int) -> np.ndarray:
    """Chance of every trial (sorted, best first) to be the best among k drawn from the pool without putting back.

    This is exact, so no luck of one order of the trials is left in the curve.
    """
    n = len(pool)
    out, rest = np.zeros(n), 1.0
    for i in range(n - k + 1):
        # the i better ones were not drawn (rest), and this one is
        out[i] = rest * k / (n - i)
        rest *= 1 - k / (n - i)
    return out


def curve_of_pool(losses: np.ndarray, budget: int) -> list[dict]:
    """Expected best loss after 1, 2, 3 ... trials, with the middle 80% of all orders."""
    s = np.sort(losses)
    out = []
    for k in range(1, budget + 1):
        w = best_of(s, k)
        c = np.cumsum(w)
        out.append({"mid": float(w @ s), "low": float(s[np.searchsorted(c, 0.1)]), "high": float(s[min(len(s) - 1, np.searchsorted(c, 0.9 - 1e-12))])})
    return out


def beats(pool: np.ndarray, k: int, value: float) -> float:
    """Chance that the best of k trials from the pool is worse than this value. Equal counts half."""
    s = np.sort(pool)
    w = best_of(s, k)
    return float(w[s > value].sum() + 0.5 * w[s == value].sum())


def needed(pool: np.ndarray, value: float) -> int | None:
    """How many trials from the pool are needed until the expected best is as good as this value."""
    s = np.sort(pool)
    return next((k for k in range(1, len(s) + 1) if float(best_of(s, k) @ s) <= value + 1e-12), None)
