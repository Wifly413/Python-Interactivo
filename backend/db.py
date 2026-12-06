"""Acceso a SQLite: esquema, carga de preguntas y conexiones."""

import json
import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"
DEFAULT_DB = Path(__file__).parent / "quiz.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS questions (
    id          INTEGER PRIMARY KEY,
    category    TEXT NOT NULL,
    difficulty  TEXT NOT NULL,
    question    TEXT NOT NULL,
    code        TEXT,
    options     TEXT NOT NULL,
    correct     INTEGER NOT NULL,
    explanation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id           TEXT PRIMARY KEY,
    category     TEXT NOT NULL,
    difficulty   TEXT NOT NULL,
    question_ids TEXT NOT NULL,
    score        INTEGER NOT NULL DEFAULT 0,
    streak       INTEGER NOT NULL DEFAULT 0,
    best_streak  INTEGER NOT NULL DEFAULT 0,
    finished     INTEGER NOT NULL DEFAULT 0,
    saved        INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS session_answers (
    session_id  TEXT NOT NULL REFERENCES sessions(id),
    question_id INTEGER NOT NULL,
    selected    INTEGER,
    correct     INTEGER NOT NULL,
    points      INTEGER NOT NULL,
    time_ms     INTEGER NOT NULL,
    PRIMARY KEY (session_id, question_id)
);

CREATE TABLE IF NOT EXISTS scores (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    category    TEXT NOT NULL,
    difficulty  TEXT NOT NULL,
    score       INTEGER NOT NULL,
    correct     INTEGER NOT NULL,
    total       INTEGER NOT NULL,
    best_streak INTEGER NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
"""


def db_path() -> str:
    return os.environ.get("QUIZ_DB", str(DEFAULT_DB))


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    """Conexión que hace commit al salir (o rollback si hay error) y se cierra."""
    conn = sqlite3.connect(db_path())
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def load_json(name: str):
    with open(DATA_DIR / name, encoding="utf-8") as f:
        return json.load(f)


def init_db() -> None:
    """Crea las tablas y recarga el banco de preguntas desde questions.json.

    Las preguntas son contenido, no datos de usuario: se reemplazan en cada
    arranque para que editar el JSON baste para actualizarlas.
    """
    data = load_json("questions.json")
    with connect() as conn:
        conn.executescript(SCHEMA)
        conn.execute("DELETE FROM questions")
        conn.executemany(
            "INSERT INTO questions (id, category, difficulty, question, code, options, correct, explanation)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (
                    i,
                    q["category"],
                    q["difficulty"],
                    q["question"],
                    q.get("code"),
                    json.dumps(q["options"], ensure_ascii=False),
                    q["correct"],
                    q["explanation"],
                )
                for i, q in enumerate(data["questions"], start=1)
            ],
        )
