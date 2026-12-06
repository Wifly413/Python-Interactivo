"""Reglas de puntuación: base por dificultad, bonus por rapidez y por racha."""

BASE_POINTS = {"facil": 100, "medio": 200, "dificil": 300}
TIME_LIMIT_S = {"facil": 20, "medio": 30, "dificil": 45}
MAX_STREAK_BONUS = 5  # la racha suma +10% por acierto seguido, hasta +50%


def points_for(difficulty: str, time_ms: int, streak: int) -> int:
    """Puntos de una respuesta correcta.

    `streak` es la racha contando ya este acierto (1 = primer acierto seguido).
    Responder al instante da +50% de la base; al agotar el tiempo, +0%.
    """
    base = BASE_POINTS[difficulty]
    limit_ms = TIME_LIMIT_S[difficulty] * 1000
    remaining = max(0, limit_ms - time_ms) / limit_ms
    speed_bonus = base * 0.5 * remaining
    multiplier = 1 + 0.1 * min(streak - 1, MAX_STREAK_BONUS)
    return round((base + speed_bonus) * multiplier)
