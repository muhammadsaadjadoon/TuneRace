import io
import time

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from tests.test_engine import table
from tunerace.api import _safe_cell, app

H = {"X-TuneRace": "1"}
PASSWORD = "a-long-test-password"
SETUP = {"target": "won", "model": "net", "metric": "logloss", "time": "day", "leave": ["amount", "class"], "size": "quick", "ranges": {"hidden": [4, 16], "batch_size": [64, 256]}}


@pytest.fixture()
def client():
    with TestClient(app, headers=H) as c:
        yield c


def send(c, url, d, name="my table.csv"):
    return c.post(url, files={"file": (name, io.BytesIO(d.to_csv(index=False).encode()))})


def start(c, **change):
    d = send(c, "/api/datasets", table()).json()
    return c.post("/api/races", json={"dataset_id": d["id"], "name": " My race ", **SETUP, **change})


def finish(c, race_id):
    for _ in range(1200):
        r = c.get(f"/api/races/{race_id}").json()
        if r["status"] != "running":
            return r
        time.sleep(0.1)
    raise AssertionError("not finished")


@pytest.fixture(scope="module")
def ready():
    with TestClient(app, headers=H) as c:
        c.post("/api/auth/guest")
        r = start(c)
        assert r.status_code == 201, r.text
        i, seen = r.json()["id"], []
        while True:
            v = c.get(f"/api/races/{i}/live", params={"after": len(seen)}).json()
            seen += v["trials"]
            if v["status"] != "running":
                break
            time.sleep(0.1)
        r = finish(c, i)
        assert r["status"] == "done", r["step"]
        yield c, r, seen


def account(c, email):
    r = c.post("/api/auth/register", json={"name": "Test", "email": email, "password": PASSWORD})
    assert r.status_code == 201, r.text


def test_accounts(client):
    account(client, "A@Example.com")
    assert client.post("/api/auth/register", json={"name": "B", "email": "a@example.com", "password": PASSWORD}).status_code == 409
    client.post("/api/auth/logout")
    assert client.get("/api/me").json()["user"] is None and client.get("/api/overview").status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": PASSWORD}).status_code == 200
    assert client.post("/api/me/password", json={"current": PASSWORD, "new": PASSWORD + "2"}).status_code == 204
    assert client.patch("/api/me", json={"name": " Saad "}).json()["user"]["name"] == "Saad"
    assert client.post("/api/me/delete", json={"password": "no"}).status_code == 422
    assert client.post("/api/me/delete", json={"password": PASSWORD + "2"}).status_code == 204


def test_sign_in_is_slowed_down(client):
    codes = [client.post("/api/auth/login", json={"email": "x@example.com", "password": "n"}).status_code for _ in range(10)]
    assert codes[:8] == [401] * 8 and codes[-1] == 429


def test_other_websites_cannot_send_changes(client):
    assert client.post("/api/auth/guest", headers={"X-TuneRace": ""}).status_code == 403


def test_bad_setup_is_refused_at_once(client):
    client.post("/api/auth/guest")
    for change in ({"target": "nothing"}, {"target": "day"}, {"metric": "rmse"}, {"model": "magic"}, {"ranges": {"hidden": [16, 4]}}, {"ranges": {"hidden": [1, 4000]}}):
        assert start(client, **change).status_code == 422
    assert client.get("/api/races").json() == []
    assert send(client, "/api/datasets", table().head(50)).status_code == 422


def test_the_live_page_sees_trials_and_the_result_is_told(ready):
    c, r, seen = ready
    assert r["name"] == "My race" and len(seen) > 20 and [t["id"] for t in seen] == list(range(1, len(seen) + 1))
    assert {t["m"] for t in seen} >= {"grid", "random", "bayes"}
    s = r["summary"]
    assert set(s["area"]) == {"grid", "random", "bayes"} and len(s["reach"]["bayes"]) == 16
    n = c.get("/api/notices").json()
    assert n[-1]["kind"] == "done" and not n[-1]["seen"]
    c.post("/api/notices/seen")
    assert all(x["seen"] for x in c.get("/api/notices").json())


def test_the_winner_scores_new_rows(ready):
    c, r, _ = ready
    u = f"/api/races/{r['id']}"
    b = c.post(f"{u}/example").json()
    assert b["rows"] == 225 and b["info"]["loss"] == pytest.approx(r["result"]["champion"]["test"], rel=1e-6)
    d = table(60, seed=5).drop(columns=["won", "amount", "class", "day"])
    b = send(c, f"{u}/score", d).json()
    assert b["rows"] == 60 and "loss" not in b["info"] and sum(b["info"]["counts"].values()) == 60
    page = c.get(f"/api/deliveries/{b['id']}", params={"skip": 50}).json()
    assert len(page["rows_shown"]) == 10 and page["columns"][:2] == ["prediction", "chance of Yes"]
    t = pd.read_csv(io.StringIO(c.get(f"/api/deliveries/{b['id']}/rows.csv").text))
    assert len(t) == 60 and t["a"].to_numpy() == pytest.approx(d["a"].to_numpy(), abs=1e-6)
    assert send(c, f"{u}/score", d.drop(columns="a")).status_code == 422
    assert c.get("/api/races").json()[0]["used"] >= 285
    assert c.delete(f"/api/deliveries/{b['id']}").status_code == 204


def test_form_program_and_files(ready):
    c, r, _ = ready
    u = f"/api/races/{r['id']}"
    values = {f["name"]: f["value"] for f in c.get(f"{u}/form").json()}
    assert set(values) == {"a", "b", "c", "colour"}
    low, high = (c.post(f"{u}/one", json={"values": {**values, "a": v}}).json()["chance of Yes"] for v in (-2, 2))
    assert low < high
    key = c.post("/api/me/key").json()["key"]
    with TestClient(app) as program:
        url = f"/api/v1/races/{r['id']}/score"
        assert program.post(url, json={"rows": [values]}).status_code == 401
        found = program.post(url, json={"rows": [values, values]}, headers={"Authorization": f"Bearer {key}"}).json()["results"]
        assert len(found) == 2 and found[0]["prediction"] in ("Yes", "No")
        c.delete("/api/me/key")
        assert program.post(url, json={"rows": [values]}, headers={"Authorization": f"Bearer {key}"}).status_code == 401
    compile(c.get(f"{u}/tuned_model.py").text, "tuned_model.py", "exec")
    t = pd.read_csv(io.StringIO(c.get(f"{u}/trials.csv").text))
    assert len(t) == len(r["result"]["trials"]) and {"learning_rate_init", "logloss", "seconds"} <= set(t.columns)
    assert c.get(f"{u}/data.csv").status_code == 200


def test_formulas_are_made_harmless():
    assert _safe_cell("=1+1") == "'=1+1" and _safe_cell("-3.5") == "-3.5" and _safe_cell("-x") == "'-x" and _safe_cell(2.0) == 2.0


def test_stop_rename_and_delete(client):
    client.post("/api/auth/guest")
    i = start(client, size="thorough").json()["id"]
    assert client.get(f"/api/races/{i}/tuned_model.py").status_code == 409 and client.post(f"/api/races/{i}/rerun").status_code == 409
    client.post(f"/api/races/{i}/stop")
    r = finish(client, i)
    assert r["status"] == "failed" and "stopped" in r["step"] and client.get("/api/notices").json() == []
    assert client.patch(f"/api/races/{i}", json={"name": "New"}).json()["name"] == "New"
    account(client, "keep@example.com")
    assert len(client.get("/api/races").json()) == 1
    assert client.delete(f"/api/races/{i}").status_code == 204 and client.get("/api/races").json() == []


def test_people_only_see_their_own_work(ready, client):
    c, r, _ = ready
    b = c.post(f"/api/races/{r['id']}/example").json()["id"]
    client.post("/api/auth/guest")
    for path in ("", "/live", "/form", "/tuned_model.py", "/data.csv", "/trials.csv"):
        assert client.get(f"/api/races/{r['id']}{path}").status_code == 404
    assert client.get(f"/api/deliveries/{b}").status_code == 404 and client.get(f"/api/deliveries/{b}/rows.csv").status_code == 404 and client.delete(f"/api/deliveries/{b}").status_code == 404
    assert client.post(f"/api/races/{r['id']}/stop").status_code == 404 and client.delete(f"/api/races/{r['id']}").status_code == 404
    assert client.get("/api/deliveries").json() == [] and client.get("/api/overview").json()["races"] == [] and client.get("/api/nothing").status_code == 404
