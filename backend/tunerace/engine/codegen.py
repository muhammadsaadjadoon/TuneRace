"""Writes a Python script that trains the winner outside TuneRace, with scikit-learn only."""

from __future__ import annotations

CLASS = {
    ("boost", True): ("sklearn.ensemble", "HistGradientBoostingRegressor"),
    ("boost", False): ("sklearn.ensemble", "HistGradientBoostingClassifier"),
    ("forest", True): ("sklearn.ensemble", "RandomForestRegressor"),
    ("forest", False): ("sklearn.ensemble", "RandomForestClassifier"),
    ("net", True): ("sklearn.neural_network", "MLPRegressor"),
    ("net", False): ("sklearn.neural_network", "MLPClassifier"),
}
FIXED = {"boost": {"early_stopping": False, "random_state": 0}, "forest": {"n_estimators": 60, "random_state": 0}, "net": {"max_iter": 15, "random_state": 0}}
SCORE = {
    "logloss": ("log_loss", "log_loss(truth, model.predict_proba(after), labels=model.classes_)"),
    "auc": ("roc_auc_score", "1 - roc_auc_score(truth, model.predict_proba(after)[:, 1])"),
    "error": ("accuracy_score", "1 - accuracy_score(truth, model.predict(after))"),
    "rmse": ("root_mean_squared_error", "root_mean_squared_error(truth, model.predict(after))"),
    "mae": ("mean_absolute_error", "mean_absolute_error(truth, model.predict(after))"),
}


def write_script(r: dict, numbers: list[str], texts: list[str], file: str) -> str:
    number = r["task"] == "number"
    home, name = CLASS[r["model"], number]
    v = dict(r["champion"]["v"])
    if "hidden" in v:
        v["hidden_layer_sizes"] = (v.pop("hidden"),)
    args = "".join(f"    {k}={x!r},\n" for k, x in (v | FIXED[r["model"]]).items())
    need, score = SCORE[r["metric"]]
    model = f"{name}(\n{args})"
    if number:
        model = f"TransformedTargetRegressor({model}, transformer=StandardScaler())"
    imports = sorted([
        "from sklearn.compose import " + ("TransformedTargetRegressor, make_column_transformer" if number else "make_column_transformer"), f"from {home} import {name}", "from sklearn.impute import SimpleImputer", f"from sklearn.metrics import {need}",
        "from sklearn.pipeline import make_pipeline", "from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler",
    ])  # fmt: skip
    y = "d[TARGET].to_numpy(float)" if number else "d[TARGET].map(lambda v: str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)).to_numpy(object)"
    if r["task"] == "binary":
        y = f"({y} == {r['classes'][1]!r}).astype(int)"
    return f'''"""Trains the model that won in TuneRace, and measures it on rows it has never seen.

Needs: pip install numpy pandas scikit-learn
Use:   python tuned_model.py {file if file.endswith(".csv") else "data.csv"}
"""

import sys

import numpy as np
import pandas as pd
{chr(10).join(imports)}

TARGET, TIME = {r["target"]!r}, {r["time"]!r}


def squash(x):
    return np.sign(x) * np.log1p(np.abs(x))


d = pd.read_csv(sys.argv[1])
d = d[d[TARGET].notna()]
d = d.sort_values(TIME, kind="stable") if TIME else d.sample(frac=1, random_state=0)
y = {y}
cut = int(0.75 * len(d))

prepare = make_column_transformer(
    (make_pipeline(SimpleImputer(strategy="median", add_indicator=True), FunctionTransformer(squash), StandardScaler()), {numbers!r}),
    (OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=10, max_categories=41, sparse_output=False), {texts!r}),
)
model = {model}
before, after, truth = prepare.fit_transform(d.iloc[:cut]), prepare.transform(d.iloc[cut:]), y[cut:]
model.fit(before, y[:cut])
print(f"{r["metric_label"]} on {{len(truth)}} new rows: {{{score}:.4f}}")
'''
