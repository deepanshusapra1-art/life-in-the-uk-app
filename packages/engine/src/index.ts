// Pure test engine — no React, no DOM, no localStorage, no network.
// Takes a question bank in, returns results out. Web and mobile both use this.

export type QuestionType = 'single' | 'true_false' | 'choose_two' | 'choose_statement';

export interface Question {
  id: string;
  mock: number;
  chapter: number;
  topic: string;
  handbookRef: string;
  type: QuestionType;
  question: string;
  options: string[];
  correct: number[];
  explanation: string;
  lastReviewed: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface TestQuestion {
  question: Question;
  /** Shuffled display order of options; displayOptions[i] is the original option at originalIndexes[i]. */
  displayOptions: string[];
  originalIndexes: number[];
}

export interface TestSession {
  mock: number;
  questions: TestQuestion[];
  answers: Record<string, number[]>;
  startedAt: number;
  timeLimitSeconds: number;
}

export const MOCK_QUESTION_COUNT = 24;
export const TIME_LIMIT_SECONDS = 45 * 60;
export const PASS_MARK = 18;

export function buildMock(bank: Question[], mockNumber: number): Question[] {
  const qs = bank.filter((q) => q.mock === mockNumber).sort((a, b) => a.id.localeCompare(b.id));
  if (qs.length !== MOCK_QUESTION_COUNT) {
    throw new Error(`Mock ${mockNumber} must have exactly ${MOCK_QUESTION_COUNT} questions, found ${qs.length}`);
  }
  return qs;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function startTest(bank: Question[], mockNumber: number): TestSession {
  const questions = shuffle(buildMock(bank, mockNumber)).map((q) => {
    const originalIndexes = shuffle(q.options.map((_, i) => i));
    return {
      question: q,
      displayOptions: originalIndexes.map((i) => q.options[i]),
      originalIndexes,
    };
  });
  return { mock: mockNumber, questions, answers: {}, startedAt: Date.now(), timeLimitSeconds: TIME_LIMIT_SECONDS };
}

/** Record an answer. selectedDisplayIndexes are indexes into the shuffled display options. */
export function answer(session: TestSession, questionId: string, selectedDisplayIndexes: number[]): TestSession {
  const tq = session.questions.find((t) => t.question.id === questionId);
  if (!tq) return session;
  const original = selectedDisplayIndexes.map((i) => tq.originalIndexes[i]).sort((a, b) => a - b);
  return { ...session, answers: { ...session.answers, [questionId]: original } };
}

export interface QuestionResult {
  question: Question;
  selected: number[];
  isCorrect: boolean;
}

export interface TestResult {
  mock: number;
  score: number;
  total: number;
  passed: boolean;
  timeTakenSeconds: number;
  results: QuestionResult[];
  chapterScores: Record<number, { correct: number; total: number }>;
}

function sameSet(a: number[], b: number[]): boolean {
  return a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');
}

export function submit(session: TestSession, submittedAt = Date.now()): TestResult {
  const results: QuestionResult[] = session.questions.map((tq) => {
    const selected = session.answers[tq.question.id] ?? [];
    return { question: tq.question, selected, isCorrect: sameSet(selected, tq.question.correct) };
  });
  const score = results.filter((r) => r.isCorrect).length;
  const chapterScores: Record<number, { correct: number; total: number }> = {};
  for (const r of results) {
    const c = (chapterScores[r.question.chapter] ??= { correct: 0, total: 0 });
    c.total += 1;
    if (r.isCorrect) c.correct += 1;
  }
  return {
    mock: session.mock,
    score,
    total: session.questions.length,
    passed: score >= PASS_MARK,
    timeTakenSeconds: Math.max(0, Math.round((submittedAt - session.startedAt) / 1000)),
    results,
    chapterScores,
  };
}

export function getWeakTopics(result: TestResult): { chapter: number; correct: number; total: number; pct: number }[] {
  return Object.entries(result.chapterScores)
    .map(([chapter, s]) => ({ chapter: Number(chapter), correct: s.correct, total: s.total, pct: s.total ? s.correct / s.total : 0 }))
    .sort((a, b) => a.pct - b.pct);
}

export function getWrongQuestions(result: TestResult): Question[] {
  return result.results.filter((r) => !r.isCorrect).map((r) => r.question);
}

/** Untimed chapter practice: 10 questions from one chapter, shuffled. */
export function buildChapterQuiz(bank: Question[], chapter: number, count = 10): Question[] {
  const pool = shuffle(bank.filter((q) => q.chapter === chapter));
  return pool.slice(0, Math.min(count, pool.length));
}

export const CHAPTER_NAMES: Record<number, string> = {
  1: 'The values and principles of the UK',
  2: 'What is the UK?',
  3: 'A long and illustrious history',
  4: 'A modern, thriving society',
  5: 'The UK government, the law and your role',
};
