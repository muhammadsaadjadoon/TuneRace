"""The settings that are searched. Every search works in a cube from 0 to 1, and this file translates to real values."""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass

import numpy as np

from .data import DataError


@dataclass(frozen=True)
class Param:
    name: str
    label: str
    low: float
    high: float
    usual: float  # the library default, as near as the range allows
    log: bool = False
    whole: bool = False
    about: str = ""

    def value(self, u: float) -> float:
        u = min(1.0, max(0.0, float(u)))
        v = math.exp(math.log(self.low) + u * (math.log(self.high) - math.log(self.low))) if self.log else self.low + u * (self.high - self.low)
        return int(min(self.high, max(self.low, round(v)))) if self.whole else float(f"{v:.6g}")

    def place(self, v: float) -> float:
        u = (math.log(v) - math.log(self.low)) / (math.log(self.high) - math.log(self.low)) if self.log else (v - self.low) / (self.high - self.low)
        return min(1.0, max(0.0, u))


# In order of importance as a person would guess it: a grid gives its levels to the first ones.
SPACES = {
    "boost": [
        Param("learning_rate", "Learning rate", 0.005, 0.6, 0.1, log=True, about="How much every new tree may correct"),
        Param("max_iter", "Number of trees", 20, 400, 100, log=True, whole=True, about="How many trees are added"),
        Param("max_leaf_nodes", "Leaves per tree", 3, 96, 31, log=True, whole=True, about="How complicated one tree may be"),
        Param("min_samples_leaf", "Rows per leaf", 2, 200, 20, log=True, whole=True, about="The smallest group a tree may form"),
        Param("l2_regularization", "L2 penalty", 0.001, 50, 0.001, log=True, about="Pulls extreme corrections back"),
    ],
    "forest": [
        Param("max_features", "Inputs per split", 0.05, 1.0, 0.3, about="Share of inputs every split may look at"),
        Param("min_samples_leaf", "Rows per leaf", 1, 60, 1, log=True, whole=True, about="The smallest group a tree may form"),
        Param("max_depth", "Depth", 2, 30, 30, log=True, whole=True, about="How many questions in a row a tree may ask"),
        Param("max_samples", "Rows per tree", 0.1, 1.0, 1.0, about="Share of rows every tree learns from"),
    ],
    "net": [
        Param("learning_rate_init", "Learning rate", 0.0001, 0.3, 0.001, log=True, about="How big every learning step is"),
        Param("hidden", "Neurons", 4, 128, 100, log=True, whole=True, about="Size of the hidden layer"),
        Param("alpha", "L2 penalty", 0.000001, 30, 0.0001, log=True, about="Pulls big weights back"),
        Param("batch_size", "Batch size", 32, 512, 200, log=True, whole=True, about="Rows per learning step"),
    ],
}
MODELS = {"boost": "Boosted trees", "forest": "Random forest", "net": "Neural network"}


def space(model: str, ranges: dict[str, list[float]] | None = None) -> list[Param]:
    """The usual space, or the same one with narrower ranges chosen by the user."""
    out = []
    for p in SPACES[model]:
        low, high = (ranges or {}).get(p.name, (p.low, p.high))
        if not (p.low <= low < high <= p.high):
            raise DataError(f"{p.label}: choose a range between {p.low:g} and {p.high:g}, with the smaller number first.")
        if p.whole and round(low) == round(high):
            raise DataError(f"{p.label}: the range must hold at least two whole numbers.")
        low, high = (round(low), round(high)) if p.whole else (low, high)
        out.append(Param(**{**asdict(p), "low": low, "high": high, "usual": min(high, max(low, p.usual))}))
    return out


def values(ps: list[Param], u: np.ndarray) -> dict[str, float]:
    return {p.name: p.value(x) for p, x in zip(ps, u, strict=True)}


def snap(ps: list[Param], u: np.ndarray) -> np.ndarray:
    """Whole numbers have steps. This gives the place of the value that is really used."""
    return np.array([p.place(p.value(x)) for p, x in zip(ps, u, strict=True)])


def usual(model: str) -> dict:
    """The defaults of scikit-learn."""
    return {"net": {"hidden": 100}}.get(model, {})


def build(model: str, task: str, v: dict, seed: int = 0):
    """An untrained model with these settings."""
    from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor, RandomForestClassifier, RandomForestRegressor
    from sklearn.neural_network import MLPClassifier, MLPRegressor

    number = task == "number"
    if model == "boost":
        return (HistGradientBoostingRegressor if number else HistGradientBoostingClassifier)(early_stopping=False, random_state=seed, **v)
    if model == "forest":
        return (RandomForestRegressor if number else RandomForestClassifier)(n_estimators=60, random_state=seed, **v)
    v = dict(v)
    return (MLPRegressor if number else MLPClassifier)(hidden_layer_sizes=(int(v.pop("hidden")),), max_iter=15, random_state=seed, **v)
