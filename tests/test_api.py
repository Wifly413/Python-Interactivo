import json

import pytest
from fastapi.testclient import TestClient

from backend import db
from backend.scoring import points_for


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("QUIZ_DB", str(tmp_path / "test.db"))
    from backend.app import app
    with TestClient(app) as c:
        yield c


def correct_index(question_id: int) -> int:
    with db.connect() as conn:
        return conn.execute("SELECT correct FROM questions WHERE id = ?", (question_id,)).fetchone()[0]


def test_meta_lists_categories_with_counts(client):
    meta = client.get("/api/meta").json()
    assert len(meta["categories"]) == 9
    assert sum(c["total"] for c in meta["categories"]) >= 80
    assert {d["id"] for d in meta["difficulties"]} == {"facil", "medio", "dificil"}


def test_session_filters_and_hides_answers(client):
    r = client.post("/api/sessions", json={"category": "strings", "difficulty": "medio", "count": 5})
    assert r.status_code == 200
    qs = r.json()["questions"]
    assert qs and all(q["category"] == "strings" and q["difficulty"] == "medio" for q in qs)
    assert all("correct" not in q and "explanation" not in q for q in qs)
    assert len({q["id"] for q in qs}) == len(qs)


def test_session_rejects_bad_filters(client):
    assert client.post("/api/sessions", json={"category": "nope"}).status_code == 400
    assert client.post("/api/sessions", json={"difficulty": "nope"}).status_code == 400
    assert client.post("/api/sessions", json={"count": 100}).status_code == 422


def test_full_game_scoring_streak_and_leaderboard(client):
    s = client.post("/api/sessions", json={"count": 5}).json()
    sid, qs = s["session_id"], s["questions"]

    expected_score = 0
    for i, q in enumerate(qs[:3], start=1):
        r = client.post(f"/api/sessions/{sid}/answers",
                        json={"question_id": q["id"], "selected": correct_index(q["id"]), "time_ms": 0}).json()
        assert r["correct"] and r["streak"] == i
        assert r["points"] == points_for(q["difficulty"], 0, i)
        expected_score += r["points"]
        assert r["score"] == expected_score

    # Fallo: rompe la racha y no suma
    wrong = (correct_index(qs[3]["id"]) + 1) % len(qs[3]["options"])
    r = client.post(f"/api/sessions/{sid}/answers",
                    json={"question_id": qs[3]["id"], "selected": wrong, "time_ms": 1000}).json()
    assert not r["correct"] and r["points"] == 0 and r["streak"] == 0

    # Tiempo agotado
    r = client.post(f"/api/sessions/{sid}/answers",
                    json={"question_id": qs[4]["id"], "selected": None, "time_ms": 999999}).json()
    assert not r["correct"]

    summary = client.post(f"/api/sessions/{sid}/finish").json()
    assert summary["score"] == expected_score
    assert summary["correct"] == 3 and summary["total"] == 5 and summary["best_streak"] == 3
    assert len(summary["review"]) == 5 and "explanation" in summary["review"][0]

    assert client.post("/api/leaderboard", json={"session_id": sid, "name": "Ada"}).json()["position"] == 1
    assert client.post("/api/leaderboard", json={"session_id": sid, "name": "Ada"}).status_code == 409
    board = client.get("/api/leaderboard").json()
    assert board[0]["name"] == "Ada" and board[0]["score"] == expected_score


def test_answer_rules(client):
    s = client.post("/api/sessions", json={"count": 5}).json()
    sid, q = s["session_id"], s["questions"][0]
    body = {"question_id": q["id"], "selected": 0, "time_ms": 100}
    assert client.post(f"/api/sessions/{sid}/answers", json=body).status_code == 200
    assert client.post(f"/api/sessions/{sid}/answers", json=body).status_code == 409
    outsider = next(i for i in range(1, 200) if i not in {x["id"] for x in s["questions"]})
    assert client.post(f"/api/sessions/{sid}/answers",
                       json={**body, "question_id": outsider}).status_code == 400
    assert client.post("/api/sessions/nope/answers", json=body).status_code == 404
    # No se puede guardar en el ranking sin terminar
    assert client.post("/api/leaderboard", json={"session_id": sid, "name": "X"}).status_code == 409


def test_points_formula():
    assert points_for("facil", 0, 1) == 150           # base 100 + 50% rapidez
    assert points_for("facil", 20_000, 1) == 100      # sin tiempo restante
    assert points_for("dificil", 45_000, 6) == 450    # 300 * 1.5 (racha máxima)
    assert points_for("dificil", 45_000, 20) == 450


# ---------- Retos ----------

SOLUTIONS = {
    "es-par": "def es_par(n):\n    return n % 2 == 0\n",
    "invertir": "def invertir(s):\n    return s[::-1]\n",
    "maximo": "def maximo(ns):\n    m = ns[0]\n    for n in ns:\n        if n > m: m = n\n    return m\n",
    "contar-vocales": "def contar_vocales(t):\n    return sum(c in 'aeiou' for c in t.lower())\n",
    "palindromo": "def es_palindromo(f):\n    s = f.lower().replace(' ', '')\n    return s == s[::-1]\n",
    "fizzbuzz": (
        "def fizzbuzz(n):\n    return ['FizzBuzz' if i % 15 == 0 else 'Fizz' if i % 3 == 0"
        " else 'Buzz' if i % 5 == 0 else str(i) for i in range(1, n + 1)]\n"
    ),
    "frecuencias": "from collections import Counter\ndef frecuencias(t):\n    return dict(Counter(t.lower().split()))\n",
    "segundo-mayor": "def segundo_mayor(ns):\n    u = sorted(set(ns))\n    return u[-2] if len(u) > 1 else None\n",
    "es-primo": (
        "def es_primo(n):\n    if n < 2: return False\n    d = 2\n    while d * d <= n:\n"
        "        if n % d == 0: return False\n        d += 1\n    return True\n"
    ),
    "aplanar": (
        "def aplanar(l):\n    r = []\n    for x in l:\n"
        "        r.extend(aplanar(x) if isinstance(x, list) else [x])\n    return r\n"
    ),
    "parentesis": (
        "def balanceado(s):\n    p = []\n    pares = {')': '(', ']': '[', '}': '{'}\n    for c in s:\n"
        "        if c in '([{': p.append(c)\n        elif c in pares:\n"
        "            if not p or p.pop() != pares[c]: return False\n    return not p\n"
    ),
    "fibonacci": "def fibonacci(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n",
}


def test_every_challenge_has_a_passing_solution(client):
    ids = [c["id"] for c in client.get("/api/challenges").json()]
    assert set(ids) == set(SOLUTIONS)
    for cid in ids:
        r = client.post(f"/api/challenges/{cid}/run", json={"code": SOLUTIONS[cid]}).json()
        assert r["error"] is None, (cid, r)
        assert r["passed"] == r["total"], (cid, [x for x in r["results"] if not x["ok"]])


def test_challenge_detail_hides_tests(client):
    c = client.get("/api/challenges/es-par").json()
    assert c["tests"] == 5 and len(c["examples"]) == 2 and "def es_par" in c["starter"]
    assert client.get("/api/challenges/nope").status_code == 404


def test_run_reports_wrong_answers_prints_and_errors(client):
    r = client.post("/api/challenges/es-par/run",
                    json={"code": "def es_par(n):\n    print('hola')\n    return True\n"}).json()
    assert 0 < r["passed"] < r["total"] and "hola" in r["stdout"]

    r = client.post("/api/challenges/es-par/run", json={"code": "def es_par(n) return 1"}).json()
    assert "SyntaxError" in r["error"]

    r = client.post("/api/challenges/es-par/run", json={"code": "x = 1"}).json()
    assert "es_par" in r["error"]

    r = client.post("/api/challenges/es-par/run",
                    json={"code": "def es_par(n):\n    return 1 / 0\n"}).json()
    assert r["passed"] == 0 and "ZeroDivisionError" in r["results"][0]["error"]


def test_run_times_out_infinite_loop(client):
    r = client.post("/api/challenges/es-par/run",
                    json={"code": "def es_par(n):\n    while True: pass\n"}).json()
    assert "Tiempo agotado" in r["error"]
