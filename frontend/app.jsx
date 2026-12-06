const { useState, useEffect, useRef, useCallback, useMemo } = React;

// ---------- Utilidades ----------

const DIFICULTADES = { facil: "Fácil", medio: "Media", dificil: "Difícil" };
const CANTIDADES = [5, 10, 15, 20];

async function api(path, body) {
  const opts = body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data && data.detail;
    throw new Error(typeof detail === "string" ? detail : "No se pudo conectar con el servidor.");
  }
  return data;
}

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    return null;
  }
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Convierte un valor JSON a cómo lo escribiría Python.
function pyRepr(v) {
  if (v === null) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "string") return "'" + v.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  if (typeof v === "object") return "{" + Object.entries(v).map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`).join(", ") + "}";
  return String(v);
}

const fmt = (n) => n.toLocaleString("es-ES");

// ---------- Piezas comunes ----------

function Code({ code }) {
  const html = useMemo(() => {
    if (window.hljs) return window.hljs.highlight(code, { language: "python" }).value;
    return code.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  }, [code]);
  return <pre className="code"><code dangerouslySetInnerHTML={{ __html: html }} /></pre>;
}

function DifficultyTag({ level }) {
  return <span className={`tag tag-${level}`}>{DIFICULTADES[level]}</span>;
}

function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="error-note" role="alert">
      <p>{error}</p>
      {onRetry && <button className="btn btn-ghost" onClick={onRetry}>Reintentar</button>}
    </div>
  );
}

// ---------- Inicio: elegir partida ----------

function Setup({ meta, onStart, starting, error }) {
  const saved = store("ajustes") || {};
  const [category, setCategory] = useState(saved.category || "todas");
  const [difficulty, setDifficulty] = useState(saved.difficulty || "todas");
  const [count, setCount] = useState(saved.count || 10);

  const available = (cat) => {
    const cats = cat === "todas" ? meta.categories : meta.categories.filter((c) => c.id === cat);
    return cats.reduce((sum, c) => sum + (difficulty === "todas" ? c.total : c.counts[difficulty] || 0), 0);
  };
  const total = available(category);

  useEffect(() => {
    if (category !== "todas" && available(category) === 0) setCategory("todas");
  }, [difficulty]);

  const start = () => {
    store("ajustes", { category, difficulty, count });
    onStart({ category, difficulty, count });
  };

  return (
    <section className="setup">
      <header className="hero">
        <h1>¿Cuánto Python sabes de verdad?</h1>
        <p className="lede">
          Preguntas de código real con temporizador. Responder rápido y encadenar aciertos da más puntos.
        </p>
      </header>

      <fieldset className="field">
        <legend>Tema</legend>
        <div className="cat-grid">
          <button
            className={`cat ${category === "todas" ? "is-on" : ""}`}
            aria-pressed={category === "todas"}
            onClick={() => setCategory("todas")}
          >
            <span className="cat-icon" aria-hidden="true">🐍</span>
            <span className="cat-name">Todo mezclado</span>
            <span className="cat-count">{available("todas")} preguntas</span>
          </button>
          {meta.categories.map((c) => {
            const n = available(c.id);
            return (
              <button
                key={c.id}
                className={`cat ${category === c.id ? "is-on" : ""}`}
                aria-pressed={category === c.id}
                disabled={n === 0}
                onClick={() => setCategory(c.id)}
              >
                <span className="cat-icon" aria-hidden="true">{c.icon}</span>
                <span className="cat-name">{c.name}</span>
                <span className="cat-count">{n === 0 ? "Sin preguntas de este nivel" : `${n} preguntas`}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="field-row">
        <fieldset className="field">
          <legend>Dificultad</legend>
          <div className="segmented">
            <button className={difficulty === "todas" ? "is-on" : ""} aria-pressed={difficulty === "todas"}
              onClick={() => setDifficulty("todas")}>Todas</button>
            {meta.difficulties.map((d) => (
              <button key={d.id} className={difficulty === d.id ? "is-on" : ""} aria-pressed={difficulty === d.id}
                onClick={() => setDifficulty(d.id)}>
                {DIFICULTADES[d.id]}
                <small>{d.time_limit} s · {d.points} pts</small>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>Preguntas</legend>
          <div className="segmented">
            {CANTIDADES.map((n) => (
              <button key={n} className={count === n ? "is-on" : ""} aria-pressed={count === n}
                onClick={() => setCount(n)}>{n}</button>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="start-row">
        <button className="btn btn-primary btn-big" onClick={start} disabled={starting || total === 0}>
          {starting ? "Preparando…" : "Empezar partida"}
        </button>
        <p className="muted">
          {total < count ? `Solo hay ${total} preguntas con estos filtros; jugarás con todas.` : "Atajos: teclas 1–4 para responder, Intro para seguir."}
        </p>
      </div>
      <ErrorNote error={error} />
    </section>
  );
}

// ---------- Partida ----------

function Timer({ limit, running, onExpire, startedAt }) {
  const [left, setLeft] = useState(limit * 1000);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const remaining = limit * 1000 - (performance.now() - startedAt);
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        clearInterval(id);
        onExpire();
      }
    }, 100);
    return () => clearInterval(id);
  }, [running, startedAt]);

  const pct = (left / (limit * 1000)) * 100;
  const secs = Math.ceil(left / 1000);
  return (
    <div className={`timer ${pct < 25 ? "is-low" : ""}`} role="timer" aria-label={`${secs} segundos restantes`}>
      <div className="timer-fill" style={{ width: `${pct}%` }} />
      <span className="timer-secs">{secs} s</span>
    </div>
  );
}

function Game({ session, onFinish, onQuit }) {
  const { questions } = session;
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState(null);     // respuesta del servidor
  const [selected, setSelected] = useState(null); // índice original elegido
  const [pending, setPending] = useState(false);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [error, setError] = useState(null);
  const [startedAt, setStartedAt] = useState(performance.now());

  const q = questions[index];
  // Orden barajado de las opciones; se envía siempre el índice original.
  const order = useMemo(() => shuffle(q.options.map((_, i) => i)), [q.id]);
  const answered = result !== null;
  const isLast = index === questions.length - 1;

  const submit = useCallback(async (choice) => {
    if (answered || pending) return;
    setPending(true);
    setSelected(choice);
    setError(null);
    try {
      const r = await api(`/api/sessions/${session.session_id}/answers`, {
        question_id: q.id,
        selected: choice,
        time_ms: Math.round(performance.now() - startedAt),
      });
      setResult(r);
      setScore(r.score);
      setStreak(r.streak);
    } catch (e) {
      setError(e.message);
      setSelected(null);
    } finally {
      setPending(false);
    }
  }, [answered, pending, q.id, startedAt]);

  const next = useCallback(() => {
    if (!answered) return;
    if (isLast) return onFinish();
    setIndex(index + 1);
    setResult(null);
    setSelected(null);
    setStartedAt(performance.now());
  }, [answered, isLast, index]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      const n = Number(e.key);
      if (!answered && n >= 1 && n <= order.length) submit(order[n - 1]);
      if (answered && e.key === "Enter") { e.preventDefault(); next(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answered, order, submit, next]);

  const nextBtn = useRef(null);
  useEffect(() => { if (answered && nextBtn.current) nextBtn.current.focus(); }, [answered]);

  const optionState = (orig) => {
    if (!answered) return orig === selected ? "is-pending" : "";
    if (orig === result.correct_index) return "is-right";
    if (orig === selected) return "is-wrong";
    return "is-dim";
  };

  return (
    <section className="game">
      <div className="game-bar">
        <div className="progress" aria-label={`Pregunta ${index + 1} de ${questions.length}`}>
          <span className="progress-text">Pregunta {index + 1} de {questions.length}</span>
          <div className="progress-track">
            {questions.map((_, i) => (
              <span key={i} className={`progress-step ${i < index || (i === index && answered) ? "is-done" : ""} ${i === index ? "is-now" : ""}`} />
            ))}
          </div>
        </div>
        <div className="stats">
          <span className={`streak ${streak >= 2 ? "is-hot" : ""}`} title="Racha de aciertos seguidos">
            Racha ×{streak}
          </span>
          <span className="score-now">{fmt(score)} pts</span>
        </div>
      </div>

      <article className="question" key={q.id}>
        <div className="question-meta">
          <span className="muted">{session.categoryNames[q.category]}</span>
          <DifficultyTag level={q.difficulty} />
        </div>
        <h2 className="question-text">{q.question}</h2>

        <Timer
          key={q.id}
          limit={q.time_limit}
          running={!answered && !pending}
          startedAt={startedAt}
          onExpire={() => submit(null)}
        />
        {q.code && <Code code={q.code} />}

        <ol className={`options ${q.code ? "options-code" : ""}`}>
          {order.map((orig, pos) => (
            <li key={orig}>
              <button
                className={`option ${optionState(orig)}`}
                onClick={() => submit(orig)}
                disabled={answered || pending}
              >
                <kbd>{pos + 1}</kbd>
                <span className="option-text">{q.options[orig]}</span>
                {answered && orig === result.correct_index && <span className="mark" aria-label="Correcta">✓</span>}
                {answered && orig === selected && orig !== result.correct_index && <span className="mark" aria-label="Tu respuesta">✗</span>}
              </button>
            </li>
          ))}
        </ol>

        <ErrorNote error={error} />

        {answered && (
          <div className={`feedback ${result.correct ? "is-right" : "is-wrong"}`}>
            <p className="feedback-head">
              {result.correct
                ? <>Correcto <strong className="points">+{fmt(result.points)}</strong>{result.streak >= 2 && <span> · racha de {result.streak}</span>}</>
                : selected === null ? "Se acabó el tiempo" : "Incorrecto"}
            </p>
            <p>{result.explanation}</p>
          </div>
        )}

        <div className="game-actions">
          <button className="btn btn-ghost" onClick={onQuit}>Abandonar</button>
          {answered && (
            <button ref={nextBtn} className="btn btn-primary" onClick={next}>
              {isLast ? "Ver resultados" : "Siguiente pregunta"}
            </button>
          )}
        </div>
      </article>
    </section>
  );
}

// ---------- Resultados ----------

function Results({ summary, session, onReplay, onSetup, onRanking }) {
  const [name, setName] = useState(store("nombre") || "");
  const [saved, setSaved] = useState(summary.saved ? {} : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [onlyMisses, setOnlyMisses] = useState(false);

  const pct = Math.round((summary.correct / summary.total) * 100);
  const verdict =
    pct === 100 ? "Pleno. Ni una sola duda." :
    pct >= 80 ? "Muy sólido: dominas esta parte de Python." :
    pct >= 50 ? "Buena base. Repasa los fallos de abajo y vuelve a intentarlo." :
    "Hay terreno por recorrer. Las explicaciones de abajo son el mejor punto de partida.";

  const save = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const r = await api("/api/leaderboard", { session_id: session.session_id, name: name.trim() });
      store("nombre", name.trim());
      setSaved(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const review = onlyMisses ? summary.review.filter((r) => !r.is_correct) : summary.review;

  return (
    <section className="results">
      <header className="results-head">
        <p className="results-score"><strong>{fmt(summary.score)}</strong> puntos</p>
        <p className="lede">{verdict}</p>
        <dl className="results-stats">
          <div><dt>Aciertos</dt><dd>{summary.correct} de {summary.total}</dd></div>
          <div><dt>Mejor racha</dt><dd>{summary.best_streak}</dd></div>
          <div><dt>Precisión</dt><dd>{pct}%</dd></div>
        </dl>
      </header>

      {Object.keys(summary.by_category).length > 1 && (
        <div className="by-cat">
          <h3>Por tema</h3>
          {Object.entries(summary.by_category).map(([cat, v]) => (
            <div className="by-cat-row" key={cat}>
              <span>{session.categoryNames[cat]}</span>
              <div className="bar"><div className="bar-fill" style={{ width: `${(v.correct / v.total) * 100}%` }} /></div>
              <span className="muted">{v.correct}/{v.total}</span>
            </div>
          ))}
        </div>
      )}

      <div className="save-box">
        {saved ? (
          <p>
            Guardado en el ranking{saved.position ? <> en el puesto <strong>{saved.position}</strong></> : ""}.{" "}
            <button className="link" onClick={onRanking}>Ver ranking</button>
          </p>
        ) : (
          <form onSubmit={save} className="save-form">
            <label htmlFor="nombre">Tu nombre para el ranking</label>
            <div className="save-row">
              <input id="nombre" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Ada Lovelace" />
              <button className="btn btn-primary" disabled={saving || !name.trim()}>
                {saving ? "Guardando…" : "Guardar puntuación"}
              </button>
            </div>
          </form>
        )}
        <ErrorNote error={error} />
      </div>

      <div className="results-actions">
        <button className="btn btn-primary" onClick={onReplay}>Jugar otra vez</button>
        <button className="btn btn-ghost" onClick={onSetup}>Cambiar tema o dificultad</button>
      </div>

      <div className="review">
        <div className="review-head">
          <h3>Repaso</h3>
          <label className="check">
            <input type="checkbox" checked={onlyMisses} onChange={(e) => setOnlyMisses(e.target.checked)} />
            Solo los fallos
          </label>
        </div>
        {review.length === 0 && <p className="muted">No has fallado ninguna. Prueba una dificultad mayor.</p>}
        {review.map((r) => (
          <details key={r.id} className={`review-item ${r.is_correct ? "is-right" : "is-wrong"}`} open={!r.is_correct}>
            <summary>
              <span className="mark">{r.is_correct ? "✓" : "✗"}</span>
              <span className="review-q">{r.code ? r.code.split("\n")[0] + (r.code.includes("\n") ? " …" : "") : r.question}</span>
              <DifficultyTag level={r.difficulty} />
            </summary>
            <div className="review-body">
              <p>{r.question}</p>
              {r.code && <Code code={r.code} />}
              <p>
                {r.selected === null
                  ? <span className="muted">Sin responder a tiempo. </span>
                  : !r.is_correct && <>Tu respuesta: <code className="inline wrong">{r.options[r.selected]}</code>. </>}
                Correcta: <code className="inline right">{r.options[r.correct_index]}</code>
              </p>
              <p className="explanation">{r.explanation}</p>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

// ---------- Retos de código ----------

// Inserta texto en el cursor como si se hubiera tecleado: mueve el cursor
// y conserva Ctrl+Z. Si el navegador no lo soporta, cae a setRangeText.
function insertAtCursor(el, text) {
  if (!document.execCommand("insertText", false, text)) {
    el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function Editor({ value, onChange, onRun }) {
  const onKeyDown = (e) => {
    const el = e.target;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      onRun();
      return;
    }
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      insertAtCursor(el, "    ");
    }
    if (e.key === "Enter") {
      // Mantiene la sangría y añade un nivel después de ':'
      e.preventDefault();
      const line = el.value.slice(0, el.selectionStart).split("\n").pop();
      let indent = line.match(/^\s*/)[0];
      if (line.trimEnd().endsWith(":")) indent += "    ";
      insertAtCursor(el, "\n" + indent);
    }
  };
  const lines = value.split("\n").length;
  return (
    <div className="editor">
      <div className="editor-gutter" aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => <span key={i}>{i + 1}</span>)}
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        spellCheck="false"
        autoCapitalize="off"
        autoComplete="off"
        aria-label="Editor de código"
        rows={Math.max(10, lines + 1)}
      />
    </div>
  );
}

function Challenges() {
  const [list, setList] = useState(null);
  const [current, setCurrent] = useState(null);
  const [code, setCode] = useState("");
  const [run, setRun] = useState(null);
  const [running, setRunning] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [error, setError] = useState(null);
  const [solved, setSolved] = useState(() => store("retos-resueltos") || {});

  const load = () => {
    setError(null);
    api("/api/challenges").then(setList).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  const open = async (id) => {
    setError(null);
    try {
      const c = await api(`/api/challenges/${id}`);
      setCurrent(c);
      setCode(store(`reto-${id}`) || c.starter);
      setRun(null);
      setShowHint(false);
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => { if (list && !current) open(list[0].id); }, [list]);

  const updateCode = (v) => {
    setCode(v);
    store(`reto-${current.id}`, v);
  };

  const execute = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const r = await api(`/api/challenges/${current.id}/run`, { code });
      setRun(r);
      if (r.passed === r.total && !r.error) {
        const s = { ...solved, [current.id]: true };
        setSolved(s);
        store("retos-resueltos", s);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setRunning(false);
    }
  };

  if (!list) return <section className="challenges"><ErrorNote error={error} onRetry={load} />{!error && <p className="muted">Cargando retos…</p>}</section>;

  const call = (args) => `${current.function}(${args.map(pyRepr).join(", ")})`;
  const allPassed = run && !run.error && run.passed === run.total;

  return (
    <section className="challenges">
      <header className="hero hero-small">
        <h1>Retos de código</h1>
        <p className="lede">
          Escribe la función y ejecútala contra los tests. Tu código se ejecuta con Python de verdad en el servidor.
          Llevas {Object.keys(solved).length} de {list.length} resueltos.
        </p>
      </header>

      <div className="ch-layout">
        <nav className="ch-list" aria-label="Retos">
          {["facil", "medio", "dificil"].map((lvl) => (
            <div key={lvl} className="ch-group">
              <h3>{DIFICULTADES[lvl]}</h3>
              {list.filter((c) => c.difficulty === lvl).map((c) => (
                <button key={c.id} className={`ch-item ${current && current.id === c.id ? "is-on" : ""}`}
                  aria-current={current && current.id === c.id} onClick={() => open(c.id)}>
                  <span>{c.title}</span>
                  {solved[c.id] && <span className="solved" aria-label="Resuelto">✓</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        {current && (
          <div className="ch-main">
            <div className="question-meta">
              <h2 className="ch-title">{current.title}</h2>
              <DifficultyTag level={current.difficulty} />
            </div>
            <p>{current.description}</p>
            <div className="examples">
              {current.examples.map((ex, i) => (
                <code key={i} className="example">{call(ex.args)} <span className="muted">devuelve</span> {pyRepr(ex.expected)}</code>
              ))}
            </div>

            <Editor value={code} onChange={updateCode} onRun={execute} />

            <div className="ch-actions">
              <button className="btn btn-primary" onClick={execute} disabled={running}>
                {running ? "Ejecutando…" : "Ejecutar tests"}
              </button>
              <span className="muted kbd-hint">Ctrl + Intro</span>
              <span className="spacer" />
              <button className="btn btn-ghost" onClick={() => setShowHint(!showHint)}>
                {showHint ? "Ocultar pista" : "Ver pista"}
              </button>
              <button className="btn btn-ghost" onClick={() => updateCode(current.starter)}>Restablecer</button>
            </div>
            {showHint && <p className="hint">{current.hint}</p>}
            <ErrorNote error={error} />

            {run && (
              <div className={`run ${allPassed ? "is-right" : "is-wrong"}`}>
                <p className="run-head">
                  {run.error ? "No se pudo ejecutar" :
                   allPassed ? `Superados los ${run.total} tests. Reto resuelto.` :
                   `${run.passed} de ${run.total} tests superados`}
                </p>
                {run.error && <pre className="run-error">{run.error}</pre>}
                {run.results.length > 0 && (
                  <ul className="tests">
                    {run.results.map((t, i) => (
                      <li key={i} className={t.ok ? "is-right" : "is-wrong"}>
                        <span className="mark">{t.ok ? "✓" : "✗"}</span>
                        <code>{call(t.args)}</code>
                        {!t.ok && (
                          <span className="test-detail">
                            {t.error ? <>lanzó <code>{t.error}</code></> :
                              <>esperado <code>{pyRepr(t.expected)}</code>, obtenido <code>{t.got}</code></>}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {run.stdout && (
                  <>
                    <p className="muted">Salida de print():</p>
                    <pre className="stdout">{run.stdout}</pre>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ---------- Ranking ----------

function Ranking({ categoryNames }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const load = () => {
    setError(null);
    api("/api/leaderboard?limit=20").then(setRows).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  return (
    <section className="ranking">
      <header className="hero hero-small">
        <h1>Ranking</h1>
        <p className="lede">Las 20 mejores partidas guardadas.</p>
      </header>
      <ErrorNote error={error} onRetry={load} />
      {rows && rows.length === 0 && <p className="muted">Aún no hay partidas guardadas. Termina una y guarda tu nombre para aparecer aquí.</p>}
      {rows && rows.length > 0 && (
        <table className="table">
          <thead>
            <tr><th scope="col">Puesto</th><th scope="col">Nombre</th><th scope="col">Tema</th><th scope="col">Nivel</th><th scope="col" className="num">Aciertos</th><th scope="col" className="num">Puntos</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={i < 3 ? "is-top" : ""}>
                <td>{i + 1}</td>
                <td>{r.name}</td>
                <td>{r.category === "todas" ? "Todo mezclado" : categoryNames[r.category] || r.category}</td>
                <td>{r.difficulty === "todas" ? "Todas" : DIFICULTADES[r.difficulty]}</td>
                <td className="num">{r.correct}/{r.total}</td>
                <td className="num"><strong>{fmt(r.score)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

// ---------- App ----------

function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || null);
  const isDark = theme ? theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  const toggle = () => {
    const t = isDark ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("tema", t); } catch (e) {}
    setTheme(t);
  };
  return (
    <button className="theme-toggle" onClick={toggle} aria-label={isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}>
      {isDark ? "☀" : "☾"}
    </button>
  );
}

function App() {
  const [tab, setTab] = useState("jugar");
  const [meta, setMeta] = useState(null);
  const [metaError, setMetaError] = useState(null);
  const [session, setSession] = useState(null);
  const [summary, setSummary] = useState(null);
  const [lastSettings, setLastSettings] = useState(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);

  const loadMeta = () => {
    setMetaError(null);
    api("/api/meta").then(setMeta).catch(() =>
      setMetaError("No se pudo cargar el cuestionario. Comprueba que el servidor está en marcha (uvicorn backend.app:app)."));
  };
  useEffect(loadMeta, []);

  const categoryNames = useMemo(
    () => Object.fromEntries((meta ? meta.categories : []).map((c) => [c.id, c.name])),
    [meta]
  );

  const start = async (settings) => {
    setStarting(true);
    setStartError(null);
    try {
      const s = await api("/api/sessions", settings);
      setLastSettings(settings);
      setSummary(null);
      setSession({ ...s, categoryNames });
      window.scrollTo(0, 0);
    } catch (e) {
      setStartError(e.message);
    } finally {
      setStarting(false);
    }
  };

  const finish = async () => {
    try {
      const r = await api(`/api/sessions/${session.session_id}/finish`, {});
      setSummary(r);
      window.scrollTo(0, 0);
    } catch (e) {
      setStartError(e.message);
      setSession(null);
    }
  };

  const reset = () => { setSession(null); setSummary(null); };
  const inGame = tab === "jugar" && session && !summary;

  const goTab = (t) => {
    if (inGame && t !== "jugar" && !confirm("¿Abandonar la partida en curso?")) return;
    if (inGame && t !== "jugar") reset();
    setTab(t);
  };

  let body;
  if (tab === "retos") body = <Challenges />;
  else if (tab === "ranking") body = <Ranking categoryNames={categoryNames} />;
  else if (metaError) body = <ErrorNote error={metaError} onRetry={loadMeta} />;
  else if (!meta) body = <p className="muted loading">Cargando…</p>;
  else if (summary) body = (
    <Results summary={summary} session={session}
      onReplay={() => start(lastSettings)} onSetup={reset} onRanking={() => { reset(); setTab("ranking"); }} />
  );
  else if (session) body = (
    <Game key={session.session_id} session={session} onFinish={finish}
      onQuit={() => { if (confirm("¿Abandonar la partida? No se guardará la puntuación.")) reset(); }} />
  );
  else body = <Setup meta={meta} onStart={start} starting={starting} error={startError} />;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand" onClick={() => { if (!inGame) { reset(); setTab("jugar"); } }}>
            <span className="brand-prompt" aria-hidden="true">&gt;&gt;&gt;</span> pyquiz
          </button>
          <nav className="tabs" aria-label="Secciones">
            {[["jugar", "Jugar"], ["retos", "Retos"], ["ranking", "Ranking"]].map(([id, label]) => (
              <button key={id} className={tab === id ? "is-on" : ""} aria-current={tab === id ? "page" : undefined}
                onClick={() => goTab(id)}>{label}</button>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </header>
      <main className="page">{body}</main>
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
