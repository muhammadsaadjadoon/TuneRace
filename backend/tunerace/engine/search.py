"""Grid search, random search and Bayesian optimization, written from scratch.

All three work in a cube from 0 to 1 and want small losses. The Bayesian search is a Gaussian process with a Matérn 5/2
kernel, one length per setting, and expected improvement (Jones 1998; Snoek, Larochelle and Adams 2012).
"""

from __future__ import annotations

import numpy as np
from scipy.linalg import LinAlgError, cho_solve, cholesky, solve_triangular
from scipy.optimize import minimize
from scipy.special import ndtr


def grid(usual: np.ndarray, budget: int) -> np.ndarray:
    """All combinations of a few levels. Levels go to the first settings first, and a setting with one level keeps its usual value."""
    levels = [1] * len(usual)
    while True:
        fits = [i for i in range(len(levels)) if np.prod([*levels[:i], levels[i] + 1, *levels[i + 1 :]]) <= budget]
        if not fits:
            break
        levels[min(fits, key=lambda i: (levels[i], i))] += 1
    axes = [np.array([u]) if n == 1 else (np.arange(n) + 0.5) / n for n, u in zip(levels, usual, strict=True)]
    return np.stack([a.ravel() for a in np.meshgrid(*axes, indexing="ij")], axis=1)


def random(dims: int, budget: int, seed: int) -> np.ndarray:
    return np.random.default_rng(1000 + seed).random((budget, dims))


def matern(a: np.ndarray, b: np.ndarray, length: np.ndarray) -> np.ndarray:
    r = np.sqrt(5 * np.maximum(0, (((a[:, None] - b[None]) / length) ** 2).sum(-1)))
    return (1 + r + r * r / 3) * np.exp(-r)


class Process:
    """A Gaussian process. Lengths and noise come from the data, with a mild pull towards usual values."""

    def fit(self, X: np.ndarray, y: np.ndarray) -> Process:
        top, low = np.quantile(y, 0.75), y.min()
        y = np.minimum(y, top + 1.5 * (top - low) + 1e-12)  # one terrible trial must not flatten all others
        self.mean, self.scale = float(y.mean()), float(y.std()) or 1.0
        self.X, z, n = X, (y - self.mean) / self.scale, len(y)

        def solve(t: np.ndarray):
            K = matern(X, X, np.exp(t[:-1]))
            K[np.diag_indices(n)] += np.exp(t[-1]) + 1e-8
            L = cholesky(K, lower=True)
            a = cho_solve((L, True), z)
            return L, a, max(1e-9, float(z @ a) / n)

        def cost(t: np.ndarray) -> float:
            try:
                L, _, s2 = solve(t)
            except LinAlgError:
                return 1e6
            pull = (((t[:-1] - np.log(0.5)) / 0.8) ** 2).sum() / 2 + ((t[-1] - np.log(0.01)) / 1.5) ** 2 / 2
            return 0.5 * n * np.log(s2) + np.log(np.diag(L)).sum() + pull

        d = X.shape[1]
        box = [(np.log(0.03), np.log(10))] * d + [(np.log(1e-5), np.log(1.0))]
        tries = [minimize(cost, np.r_[np.full(d, np.log(s)), np.log(0.01)], method="L-BFGS-B", bounds=box, options={"maxiter": 40}) for s in (0.3, 1.0)]
        self.t = min(tries, key=lambda r: r.fun).x
        self.L, self.a, self.s2 = solve(self.t)
        return self

    def predict(self, Q: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        K = matern(Q, self.X, np.exp(self.t[:-1]))
        v = solve_triangular(self.L, K.T, lower=True)
        sd = np.sqrt(np.maximum(1e-12, self.s2 * (1 - (v * v).sum(0))))
        return self.mean + self.scale * (K @ self.a), self.scale * sd


def improvement(mean: np.ndarray, sd: np.ndarray, best: float) -> np.ndarray:
    """How much better than the best a point will be, on average."""
    z = (best - mean) / sd
    return (best - mean) * ndtr(z) + sd * np.exp(-z * z / 2) / np.sqrt(2 * np.pi)


def first(dims: int) -> int:
    """Random trials before the Bayesian search starts to think."""
    return max(5, dims + 2)


def propose(X: np.ndarray, y: np.ndarray, rng: np.random.Generator, snap=None) -> np.ndarray:
    """The next place to try: the largest expected improvement among many candidates."""
    p = Process().fit(X, y)
    best = X[np.argsort(y, kind="stable")[:3]]
    near = np.concatenate([np.clip(b + rng.normal(0, s, (150, X.shape[1])), 0, 1) for b in best for s in (0.04, 0.15)])
    Q = np.concatenate([rng.random((1500, X.shape[1])), near])
    if snap:
        Q = np.array([snap(q) for q in Q])
    m, sd = p.predict(Q)
    gain = improvement(m, sd, float(p.predict(X)[0].min()))
    gain[(np.abs(Q[:, None] - X[None]).max(-1) < 1e-6).any(1)] = -1  # never the same settings twice
    return Q[int(np.argmax(gain))]
