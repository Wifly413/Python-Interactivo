const { useState } = React;

const PythonQuiz = () => {
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [showResult, setShowResult] = useState(false);
  const [score, setScore] = useState(0);
  const [answeredQuestions, setAnsweredQuestions] = useState([]);

  const questions = [
    {
      question: "¿Cuál es la salida de: print(type([]) == list)?",
      options: ["True", "False", "Error", "None"],
      correct: 0,
      explanation: "type([]) devuelve <class 'list'>, y list es la clase list, por lo que la comparación es True."
    },
    {
      question: "¿Qué hace el método .strip() en Python?",
      options: [
        "Elimina todos los espacios de una cadena",
        "Elimina espacios al inicio y final de una cadena",
        "Divide una cadena en una lista",
        "Convierte una cadena a minúsculas"
      ],
      correct: 1,
      explanation: ".strip() elimina espacios en blanco (y otros caracteres especificados) solo al inicio y al final de la cadena."
    },
    {
      question: "¿Cuál es el resultado de: 3 * 'ab' + '2'?",
      options: ["'ababab2'", "'ab6'", "Error", "'3ab2'"],
      correct: 0,
      explanation: "En Python, multiplicar una cadena por un número la repite. 3 * 'ab' = 'ababab', luego se concatena con '2'."
    },
    {
      question: "¿Qué estructura de datos NO permite elementos duplicados?",
      options: ["list", "tuple", "set", "dict"],
      correct: 2,
      explanation: "Un set en Python automáticamente elimina elementos duplicados, manteniendo solo valores únicos."
    },
    {
      question: "¿Cuál es la salida de: bool([])?",
      options: ["True", "False", "Error", "None"],
      correct: 1,
      explanation: "Una lista vacía [] se evalúa como False en un contexto booleano. Las colecciones vacías son 'falsy'."
    },
    {
      question: "¿Qué palabra clave se usa para crear una función generadora?",
      options: ["return", "yield", "generate", "next"],
      correct: 1,
      explanation: "La palabra clave 'yield' convierte una función en un generador, permitiendo pausar y reanudar su ejecución."
    },
    {
      question: "¿Cuál es el resultado de: list(range(3, 0, -1))?",
      options: ["[3, 2, 1]", "[0, 1, 2, 3]", "[3, 2, 1, 0]", "Error"],
      correct: 0,
      explanation: "range(3, 0, -1) genera números desde 3 (incluido) hasta 0 (excluido) en pasos de -1: [3, 2, 1]."
    },
    {
      question: "¿Qué hace el operador ** en Python?",
      options: [
        "Multiplicación",
        "Exponenciación",
        "División entera",
        "Desempaquetado de diccionarios"
      ],
      correct: 1,
      explanation: "** se usa para exponenciación (ej: 2**3 = 8). También se usa para desempaquetar diccionarios en contextos específicos."
    }
  ];

  const handleAnswer = (index) => {
    if (selectedAnswer !== null) return;
    
    setSelectedAnswer(index);
    setAnsweredQuestions([...answeredQuestions, currentQuestion]);
    
    if (index === questions[currentQuestion].correct) {
      setScore(score + 1);
    }
  };

  const nextQuestion = () => {
    if (currentQuestion < questions.length - 1) {
      setCurrentQuestion(currentQuestion + 1);
      setSelectedAnswer(null);
    } else {
      setShowResult(true);
    }
  };

  const resetQuiz = () => {
    setCurrentQuestion(0);
    setSelectedAnswer(null);
    setShowResult(false);
    setScore(0);
    setAnsweredQuestions([]);
  };

  if (showResult) {
    const percentage = Math.round((score / questions.length) * 100);
    return (
      <div className="quiz-container">
        <div className="result-card">
          <div className="result-header">
            <div className="result-emoji">
              {percentage >= 80 ? '🎉' : percentage >= 60 ? '👍' : '💪'}
            </div>
            <h2 className="result-title">¡Quiz Completado!</h2>
            <p className="result-subtitle">Has terminado el cuestionario</p>
          </div>
          
          <div className="score-box">
            <div className="score-number">{score}/{questions.length}</div>
            <div className="score-percentage">{percentage}% correctas</div>
          </div>

          <p className="result-message">
            {percentage >= 80 ? '¡Excelente trabajo! Dominas Python.' :
             percentage >= 60 ? '¡Bien hecho! Sigue practicando.' :
             '¡Sigue aprendiendo! La práctica hace al maestro.'}
          </p>

          <button onClick={resetQuiz} className="reset-button">
            <span className="button-icon">↻</span>
            Reintentar Quiz
          </button>
        </div>
      </div>
    );
  }

  const currentQ = questions[currentQuestion];
  const isAnswered = selectedAnswer !== null;

  return (
    <div className="quiz-app">
      <div className="quiz-card">
        <div className="quiz-header">
          <div className="header-content">
            <h1 className="quiz-title">Cuestionario de Python</h1>
            <div className="score-badge">
              <span className="score-current">{score}</span> / {questions.length}
            </div>
          </div>
          <div className="progress-container">
            <div className="progress-bar">
              <div 
                className="progress-fill"
                style={{ width: `${((currentQuestion + 1) / questions.length) * 100}%` }}
              />
            </div>
            <span className="progress-text">
              {currentQuestion + 1}/{questions.length}
            </span>
          </div>
        </div>

        <div className="quiz-content">
          <h2 className="question-text">{currentQ.question}</h2>

          <div className="options-container">
            {currentQ.options.map((option, index) => {
              const isCorrect = index === currentQ.correct;
              const isSelected = index === selectedAnswer;
              
              let buttonClass = "option-button ";
              
              if (!isAnswered) {
                buttonClass += "option-default";
              } else {
                if (isCorrect) {
                  buttonClass += "option-correct";
                } else if (isSelected) {
                  buttonClass += "option-incorrect";
                } else {
                  buttonClass += "option-disabled";
                }
              }

              return (
                <button
                  key={index}
                  onClick={() => handleAnswer(index)}
                  className={buttonClass}
                  disabled={isAnswered}
                >
                  <span>{option}</span>
                  {isAnswered && isCorrect && <span className="icon-check">✓</span>}
                  {isAnswered && isSelected && !isCorrect && <span className="icon-x">✗</span>}
                </button>
              );
            })}
          </div>

          {isAnswered && (
            <div className="explanation-box">
              <p className="explanation-title">Explicación:</p>
              <p className="explanation-text">{currentQ.explanation}</p>
            </div>
          )}

          {isAnswered && (
            <button onClick={nextQuestion} className="next-button">
              {currentQuestion < questions.length - 1 ? 'Siguiente Pregunta →' : 'Ver Resultados 🎯'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<PythonQuiz />);