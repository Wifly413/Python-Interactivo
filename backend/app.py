"""API del cuestionario de Python.

Arrancar desde la raíz del proyecto:
    .venv/Scripts/python -m uvicorn backend.app:app --reload
"""

import json
import random
import subprocess
import sys
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import db
from backend.scoring import BASE_POINTS, TIME_LIMIT_S, points_for

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
RUNNER = Path(__file__).parent / "runner.py"
RUN_TIMEOUT_S = 5
ALL = "todas"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="Cuestionario de Python", lifespan=lifespan)


# ---------- Modelos ----------

class SessionIn(BaseModel):
    category: str = ALL
    difficulty: str = ALL
    count: int = Field(10, ge=5, le=30)


class AnswerIn(BaseModel):
    question_id: int
    selected: int | None = None  # None = se acabó el tiempo
    time_ms: int = Field(ge=0)


class ScoreIn(BaseModel):
    session_id: str
    name: str = Field(min_length=1, max_length=24)


class CodeIn(BaseModel):
    code: str = Field(max_length=20000)


# ---------- Utilidades ----------

def categories() -> list[dict]:
    return db.load_json("questions.json")["categories"]


def challenges() -> list[dict]:
    return db.load_json("challenges.json")["challenges"]


def get_session(conn, session_id: str):
    row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Partida no encontrada")
    return row


def public_question(row) -> dict:
    """Pregunta sin la respuesta correcta ni la explicación."""
    return {
        "id": row["id"],
        "category": row["category"],
        "difficulty": row["difficulty"],
        "question": row["question"],
        "code": row["code"],
        "options": json.loads(row["options"]),
        "time_limit": TIME_LIMIT_S[row["difficulty"]],
    }


# ---------- Cuestionario ----------

@app.get("/api/meta")
def meta():
    with db.connect() as conn:
        counts = conn.execute(
            "SELECT category, difficulty, COUNT(*) AS n FROM questions GROUP BY category, difficulty"
        ).fetchall()
    by_cat: dict[str, dict[str, int]] = {}
    for r in counts:
        by_cat.setdefault(r["category"], {})[r["difficulty"]] = r["n"]
    return {
        "categories": [
            {**c, "counts": by_cat.get(c["id"], {}), "total": sum(by_cat.get(c["id"], {}).values())}
            for c in categories()
        ],
        "difficulties": [
            {"id": d, "points": BASE_POINTS[d], "time_limit": TIME_LIMIT_S[d]} for d in BASE_POINTS
        ],
    }


@app.post("/api/sessions")
def create_session(body: SessionIn):
    valid_cats = {c["id"] for c in categories()}
    if body.category != ALL and body.category not in valid_cats:
        raise HTTPException(400, "Categoría desconocida")
    if body.difficulty != ALL and body.difficulty not in BASE_POINTS:
        raise HTTPException(400, "Dificultad desconocida")

    query, params = "SELECT * FROM questions WHERE 1=1", []
    if body.category != ALL:
        query += " AND category = ?"
        params.append(body.category)
    if body.difficulty != ALL:
        query += " AND difficulty = ?"
        params.append(body.difficulty)

    with db.connect() as conn:
        rows = conn.execute(query, params).fetchall()
        if not rows:
            raise HTTPException(404, "No hay preguntas con esos filtros")
        picked = random.sample(rows, min(body.count, len(rows)))
        session_id = uuid.uuid4().hex
        conn.execute(
            "INSERT INTO sessions (id, category, difficulty, question_ids) VALUES (?, ?, ?, ?)",
            (session_id, body.category, body.difficulty, json.dumps([r["id"] for r in picked])),
        )
    return {"session_id": session_id, "questions": [public_question(r) for r in picked]}


@app.post("/api/sessions/{session_id}/answers")
def answer(session_id: str, body: AnswerIn):
    with db.connect() as conn:
        session = get_session(conn, session_id)
        if session["finished"]:
            raise HTTPException(409, "La partida ya terminó")
        if body.question_id not in json.loads(session["question_ids"]):
            raise HTTPException(400, "La pregunta no pertenece a esta partida")
        already = conn.execute(
            "SELECT 1 FROM session_answers WHERE session_id = ? AND question_id = ?",
            (session_id, body.question_id),
        ).fetchone()
        if already:
            raise HTTPException(409, "Pregunta ya respondida")

        q = conn.execute("SELECT * FROM questions WHERE id = ?", (body.question_id,)).fetchone()
        time_ms = min(body.time_ms, TIME_LIMIT_S[q["difficulty"]] * 1000)
        correct = body.selected == q["correct"]
        streak = session["streak"] + 1 if correct else 0
        points = points_for(q["difficulty"], time_ms, streak) if correct else 0
        score = session["score"] + points
        best = max(session["best_streak"], streak)

        conn.execute(
            "INSERT INTO session_answers (session_id, question_id, selected, correct, points, time_ms)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (session_id, body.question_id, body.selected, int(correct), points, time_ms),
        )
        conn.execute(
            "UPDATE sessions SET score = ?, streak = ?, best_streak = ? WHERE id = ?",
            (score, streak, best, session_id),
        )
    return {
        "correct": correct,
        "correct_index": q["correct"],
        "explanation": q["explanation"],
        "points": points,
        "score": score,
        "streak": streak,
    }


@app.post("/api/sessions/{session_id}/finish")
def finish(session_id: str):
    with db.connect() as conn:
        session = get_session(conn, session_id)
        conn.execute("UPDATE sessions SET finished = 1 WHERE id = ?", (session_id,))
        ids = json.loads(session["question_ids"])
        answers = {
            r["question_id"]: r
            for r in conn.execute("SELECT * FROM session_answers WHERE session_id = ?", (session_id,))
        }
        questions = {
            r["id"]: r
            for r in conn.execute(
                f"SELECT * FROM questions WHERE id IN ({','.join('?' * len(ids))})", ids
            )
        }

    review = []
    for qid in ids:
        q, a = questions[qid], answers.get(qid)
        review.append({
            **public_question(q),
            "selected": a["selected"] if a else None,
            "correct_index": q["correct"],
            "is_correct": bool(a and a["correct"]),
            "points": a["points"] if a else 0,
            "explanation": q["explanation"],
        })

    correct_count = sum(r["is_correct"] for r in review)
    by_category: dict[str, dict[str, int]] = {}
    for r in review:
        c = by_category.setdefault(r["category"], {"correct": 0, "total": 0})
        c["total"] += 1
        c["correct"] += r["is_correct"]

    return {
        "score": session["score"],
        "correct": correct_count,
        "total": len(ids),
        "best_streak": session["best_streak"],
        "by_category": by_category,
        "review": review,
        "saved": bool(session["saved"]),
    }


# ---------- Ranking ----------

@app.get("/api/leaderboard")
def leaderboard(limit: int = 10):
    limit = max(1, min(limit, 50))
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT name, category, difficulty, score, correct, total, best_streak, created_at"
            " FROM scores ORDER BY score DESC, created_at ASC LIMIT ?",
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/leaderboard")
def save_score(body: ScoreIn):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "El nombre no puede estar vacío")
    with db.connect() as conn:
        session = get_session(conn, body.session_id)
        if not session["finished"]:
            raise HTTPException(409, "Termina la partida antes de guardarla")
        if session["saved"]:
            raise HTTPException(409, "Esta partida ya está en el ranking")
        stats = conn.execute(
            "SELECT COALESCE(SUM(correct), 0) AS c FROM session_answers WHERE session_id = ?",
            (body.session_id,),
        ).fetchone()
        total = len(json.loads(session["question_ids"]))
        conn.execute(
            "INSERT INTO scores (name, category, difficulty, score, correct, total, best_streak)"
            " VALUES (?, ?, ?, ?, ?, ?, ?)",
            (name, session["category"], session["difficulty"], session["score"],
             stats["c"], total, session["best_streak"]),
        )
        conn.execute("UPDATE sessions SET saved = 1 WHERE id = ?", (body.session_id,))
        position = conn.execute(
            "SELECT COUNT(*) + 1 AS p FROM scores WHERE score > ?", (session["score"],)
        ).fetchone()["p"]
    return {"position": position}


# ---------- Retos de código ----------

def find_challenge(challenge_id: str) -> dict:
    for c in challenges():
        if c["id"] == challenge_id:
            return c
    raise HTTPException(404, "Reto no encontrado")


@app.get("/api/challenges")
def list_challenges():
    return [
        {k: c[k] for k in ("id", "title", "difficulty")} | {"tests": len(c["tests"])}
        for c in challenges()
    ]


@app.get("/api/challenges/{challenge_id}")
def get_challenge(challenge_id: str):
    c = find_challenge(challenge_id)
    return {
        **{k: c[k] for k in ("id", "title", "difficulty", "description", "function", "starter", "hint")},
        "examples": c["tests"][:2],
        "tests": len(c["tests"]),
    }


@app.post("/api/challenges/{challenge_id}/run")
def run_challenge(challenge_id: str, body: CodeIn):
    """Ejecuta el código en un proceso aparte con límite de tiempo.

    No es un sandbox: el código corre con los permisos del servidor. Pensado
    para usar en local (uvicorn escucha en 127.0.0.1 por defecto).
    """
    c = find_challenge(challenge_id)
    payload = json.dumps({"code": body.code, "function": c["function"], "tests": c["tests"]})
    try:
        proc = subprocess.run(
            [sys.executable, "-I", str(RUNNER)],
            input=payload,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=RUN_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        return {"passed": 0, "total": len(c["tests"]), "results": [], "stdout": "",
                "error": f"Tiempo agotado ({RUN_TIMEOUT_S} s). ¿Hay un bucle infinito?"}

    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return {"passed": 0, "total": len(c["tests"]), "results": [], "stdout": "",
                "error": (proc.stderr.strip().splitlines() or ["El proceso terminó sin resultado"])[-1]}

    result["total"] = len(c["tests"])
    result["passed"] = sum(r["ok"] for r in result["results"])
    return result


app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
