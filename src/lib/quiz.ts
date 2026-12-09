export interface QuizSourceLink {
  label: string
  href: string
  external?: boolean
}

export interface QuizQuestionPublic {
  id: string
  prompt: string
  choices: string[]
  context?: string | null
  source?: QuizSourceLink | null
}

export interface QuizGradeQuestion {
  id: string
  correctIndex: number
  explanation?: string
}

export interface QuizAnswerReview {
  id: string
  selectedIndex: number | null
  correctIndex: number
  correct: boolean
  explanation: string
}

export interface QuizGradeResult {
  scorePercent: number
  correctCount: number
  total: number
  passed: boolean
  results: QuizAnswerReview[]
}

export function gradeQuiz(
  questions: QuizGradeQuestion[],
  answers: Record<string, number>,
  passingScore = 80,
): QuizGradeResult {
  const total = questions.length
  if (total === 0) {
    return {
      scorePercent: 0,
      correctCount: 0,
      total: 0,
      passed: false,
      results: [],
    }
  }
  const results = questions.map((question) => {
    const selectedIndex = Number.isInteger(answers[question.id]) ? answers[question.id] : null
    const correct = selectedIndex === question.correctIndex
    return {
      id: question.id,
      selectedIndex,
      correctIndex: question.correctIndex,
      correct,
      explanation: question.explanation ?? '',
    }
  })
  const correctCount = results.filter((result) => result.correct).length
  const scorePercent = Math.round((correctCount / total) * 100)
  return {
    scorePercent,
    correctCount,
    total,
    passed: scorePercent >= passingScore,
    results,
  }
}
