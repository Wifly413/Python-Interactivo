"""Proceso hijo que ejecuta el código de un reto contra sus tests.

Lee por stdin un JSON {code, function, tests: [{args, expected}]} y escribe
por stdout un JSON con el resultado. Lo que imprima el código del usuario se
captura aparte para que no rompa la salida.
"""

import contextlib
import copy
import io
import json
import sys
import traceback

MAX_OUTPUT = 5000


def normalize(value):
    """Las tuplas se comparan como listas, porque los tests vienen de JSON."""
    if isinstance(value, tuple | list):
        return [normalize(v) for v in value]
    if isinstance(value, dict):
        return {k: normalize(v) for k, v in value.items()}
    return value


def short_error() -> str:
    lines = traceback.format_exc().strip().splitlines()
    return lines[-1] if lines else "Error desconocido"


def main() -> None:
    # -I ignora PYTHONIOENCODING; en Windows la consola no es UTF-8 por defecto.
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    payload = json.loads(sys.stdin.read())
    captured = io.StringIO()
    result = {"results": [], "error": None}

    with contextlib.redirect_stdout(captured):
        namespace: dict = {"__name__": "__reto__"}
        try:
            exec(compile(payload["code"], "<tu código>", "exec"), namespace)
        except BaseException:
            result["error"] = short_error()

        func = namespace.get(payload["function"])
        if result["error"] is None and not callable(func):
            result["error"] = f"No se encontró la función '{payload['function']}'"

        if result["error"] is None:
            for test in payload["tests"]:
                args = copy.deepcopy(test["args"])
                entry = {"args": test["args"], "expected": test["expected"]}
                try:
                    got = func(*args)
                    entry["got"] = repr(got)
                    entry["ok"] = normalize(got) == test["expected"]
                except BaseException:
                    entry["got"] = None
                    entry["ok"] = False
                    entry["error"] = short_error()
                result["results"].append(entry)

    result["stdout"] = captured.getvalue()[:MAX_OUTPUT]
    sys.stdout.write(json.dumps(result, ensure_ascii=False, default=repr))


if __name__ == "__main__":
    main()
