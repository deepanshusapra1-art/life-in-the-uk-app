import { useEffect, useMemo, useRef, useState } from 'react';
import bankJson from '../../../content/questions.json';
import {
  CHAPTER_NAMES, MOCK_QUESTION_COUNT, PASS_MARK, TIME_LIMIT_SECONDS,
  answer as engineAnswer, buildChapterQuiz, buildMock, getWeakTopics, getWrongQuestions,
  startTest, submit, type Question, type TestResult, type TestSession,
} from '@liuk/engine';

const bank = bankJson as Question[];
const STORAGE_KEY = 'liuk-progress-v1';

interface StoredResult { mock: number; score: number; passed: boolean; timeTakenSeconds: number; date: string; wrongIds: string[]; }
interface Progress { results: StoredResult[]; seenIds: string[]; inProgress: StoredSession | null; }
interface StoredSession { mock: number; questions: TestSession['questions']; answers: Record<string, number[]>; remainingSeconds: number; }

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) { const p = JSON.parse(raw); return { results: p.results ?? [], seenIds: p.seenIds ?? [], inProgress: p.inProgress ?? null }; }
  } catch { /* corrupted storage: start fresh */ }
  return { results: [], seenIds: [], inProgress: null };
}
function saveProgress(p: Progress) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* storage full/unavailable */ } }

function fmtTime(s: number) { const m = Math.floor(s / 60); const r = s % 60; return `${m}:${String(r).padStart(2, '0')}`; }

type View =
  | { name: 'home' }
  | { name: 'mock'; mock: number }
  | { name: 'results'; result: TestResult }
  | { name: 'chapter'; chapter: number }
  | { name: 'review' };

export default function App() {
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [view, setView] = useState<View>({ name: 'home' });
  const [session, setSession] = useState<TestSession | null>(null);
  const [remaining, setRemaining] = useState(TIME_LIMIT_SECONDS);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [chapterQs, setChapterQs] = useState<Question[]>([]);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [chapterAnswers, setChapterAnswers] = useState<Record<string, number[]>>({});
  const [chapterDone, setChapterDone] = useState(false);
  const timerRef = useRef<number | null>(null);

  // Persist progress on every change.
  useEffect(() => { saveProgress(progress); }, [progress]);

  // Save in-progress mock on every answer / tick.
  useEffect(() => {
    if (!session) return;
    setProgress((p) => ({ ...p, inProgress: { mock: session.mock, questions: session.questions, answers: session.answers, remainingSeconds: remaining } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, remaining]);

  const startMock = (mock: number, resume = false) => {
    if (resume && progress.inProgress && progress.inProgress.mock === mock) {
      const ip = progress.inProgress;
      setSession({ mock, questions: ip.questions, answers: ip.answers, startedAt: Date.now(), timeLimitSeconds: ip.remainingSeconds });
      setRemaining(ip.remainingSeconds);
    } else {
      const s = startTest(bank, mock);
      setSession(s);
      setRemaining(TIME_LIMIT_SECONDS);
      setProgress((p) => ({ ...p, inProgress: { mock, questions: s.questions, answers: {}, remainingSeconds: TIME_LIMIT_SECONDS } }));
    }
    setIndex(0); setSelected([]);
    setView({ name: 'mock', mock });
  };

  // Countdown — pauses when the mock view unmounts / tab closes (remaining is saved).
  useEffect(() => {
    if (view.name !== 'mock' || !session) return;
    timerRef.current = window.setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) { window.clearInterval(timerRef.current!); return 0; }
        return r - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) window.clearInterval(timerRef.current); };
  }, [view.name, session]);

  useEffect(() => {
    if (view.name === 'mock' && remaining === 0 && session) finishMock(session);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  const current = session?.questions[index];
  useEffect(() => {
    if (!current) return;
    const ans = session!.answers[current.question.id] ?? [];
    // Convert stored original indexes back to display indexes.
    setSelected(ans.map((o) => current.originalIndexes.indexOf(o)).filter((i) => i >= 0));
  }, [index, session, current]);

  const toggleSelect = (displayIdx: number) => {
    if (!current) return;
    const multi = current.question.type === 'choose_two';
    let next: number[];
    if (multi) next = selected.includes(displayIdx) ? selected.filter((i) => i !== displayIdx) : [...selected, displayIdx].slice(0, 2);
    else next = [displayIdx];
    setSelected(next);
    setSession((s) => (s ? engineAnswer(s, current.question.id, next) : s));
  };

  const finishMock = (s: TestSession) => {
    const result = submit(s);
    const wrongIds = getWrongQuestions(result).map((q) => q.id);
    setProgress((p) => ({
      results: [...p.results, { mock: result.mock, score: result.score, passed: result.passed, timeTakenSeconds: result.timeTakenSeconds, date: new Date().toISOString(), wrongIds }],
      seenIds: Array.from(new Set([...p.seenIds, ...result.results.map((r) => r.question.id)])),
      inProgress: null,
    }));
    setSession(null);
    setView({ name: 'results', result });
  };

  const bestByMock = useMemo(() => {
    const m: Record<number, StoredResult> = {};
    for (const r of progress.results) if (!m[r.mock] || r.score > m[r.mock].score) m[r.mock] = r;
    return m;
  }, [progress.results]);

  const avg = progress.results.length ? (progress.results.reduce((a, r) => a + r.score, 0) / progress.results.length).toFixed(1) : '—';
  const weak = useMemo(() => {
    const agg: Record<number, { correct: number; total: number }> = {};
    for (const r of progress.results) {
      // Recompute chapter totals from stored results is not possible; use wrongIds as a proxy via bank lookup.
      for (const id of r.wrongIds) { const q = bank.find((b) => b.id === id); if (q) { agg[q.chapter] ??= { correct: 0, total: 0 }; agg[q.chapter].total += 1; } }
    }
    return Object.entries(agg).sort((a, b) => b[1].total - a[1].total).slice(0, 3);
  }, [progress.results]);
  const nextMock = [1, 2, 3, 4, 5].find((n) => !bestByMock[n]) ?? 1;

  // ----- Chapter practice -----
  const startChapter = (chapter: number) => {
    setChapterQs(buildChapterQuiz(bank, chapter, 10));
    setChapterIndex(0); setChapterAnswers({}); setChapterDone(false);
    setView({ name: 'chapter', chapter });
  };
  const chapterScore = useMemo(() => {
    if (!chapterDone) return null;
    let s = 0;
    for (const q of chapterQs) { const a = chapterAnswers[q.id] ?? []; if (a.length === q.correct.length && [...a].sort().join() === [...q.correct].sort().join()) s++; }
    return s;
  }, [chapterDone, chapterQs, chapterAnswers]);

  const wrongBank = useMemo(() => {
    const ids = new Set(progress.results.flatMap((r) => r.wrongIds));
    return bank.filter((q) => ids.has(q.id));
  }, [progress.results]);

  return (
    <div className="app">
      <header>
        <h1>Life in the UK — Practice Mock Tests</h1>
        <button className="secondary" onClick={() => { setSession(null); setView({ name: 'home' }); }}>Home</button>
      </header>
      <p className="muted">
        Practice questions based on the Life in the UK handbook, 3rd edition (2013). These are original
        practice questions written in the style of the real test — they are <strong>not official or real exam questions</strong>.
        The real test has 24 questions in 45 minutes and you need 18 correct to pass.
        Your progress is saved on this device only.
      </p>

      {view.name === 'home' && (
        <>
          <div className="card">
            <h2>Your progress</h2>
            <p>Mocks done: {progress.results.length} &nbsp;·&nbsp; Best score: {progress.results.length ? Math.max(...progress.results.map((r) => r.score)) : '—'}/24 &nbsp;·&nbsp; Average: {avg}/24</p>
            <p>Questions seen: {progress.seenIds.length} / {bank.length}</p>
            {weak.length > 0 && <p>Weakest chapters: {weak.map(([c, s]) => `${CHAPTER_NAMES[Number(c)]} (${s.total} wrong)`).join('; ')}</p>}
            <p>Next mock to try: <strong>Mock {nextMock}</strong></p>
            <button onClick={() => startMock(nextMock)}>Start Mock {nextMock}</button>
            <button className="secondary" onClick={() => setView({ name: 'review' })} disabled={wrongBank.length === 0}>Review wrong questions ({wrongBank.length})</button>
          </div>

          <h2>Mock tests — 24 questions, 45 minutes</h2>
          <div className="grid">
            {[1, 2, 3, 4, 5].map((n) => {
              const best = bestByMock[n];
              const inProg = progress.inProgress?.mock === n;
              return (
                <div className="mock-tile" key={n}>
                  <strong>Mock {n}</strong>
                  <p className="muted">{best ? `Best: ${best.score}/24 — ${best.passed ? 'Pass' : 'Fail'}` : 'Not attempted'}</p>
                  <button onClick={() => startMock(n)}>{best ? 'Retake' : 'Start'}</button>
                  {inProg && <button className="secondary" onClick={() => startMock(n, true)}>Resume</button>}
                </div>
              );
            })}
          </div>

          <h2>Chapter practice — 10 questions, untimed</h2>
          <div className="grid">
            {[1, 2, 3, 4, 5].map((c) => (
              <div className="mock-tile" key={c}>
                <strong>Chapter {c}</strong>
                <p className="muted">{CHAPTER_NAMES[c]}</p>
                <button onClick={() => startChapter(c)}>Practise</button>
              </div>
            ))}
          </div>
        </>
      )}

      {view.name === 'mock' && session && current && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Mock {session.mock} — Question {index + 1} of {MOCK_QUESTION_COUNT}</span>
            <span className={`timer ${remaining < 300 ? 'low' : ''}`}>{fmtTime(remaining)}</span>
          </div>
          <div className="progress"><div style={{ width: `${((index + 1) / MOCK_QUESTION_COUNT) * 100}%` }} /></div>
          <h2>{current.question.question}</h2>
          <p className="muted">{current.question.type === 'choose_two' ? 'Choose TWO correct answers.' : current.question.type === 'true_false' ? 'True or false?' : current.question.type === 'choose_statement' ? 'Choose the correct statement.' : 'Choose one correct answer.'}</p>
          {current.displayOptions.map((opt, i) => (
            <button key={i} className={`option ${selected.includes(i) ? 'selected' : ''}`} onClick={() => toggleSelect(i)}>
              {String.fromCharCode(65 + i)}. {opt}
            </button>
          ))}
          <button className="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous</button>
          {index < MOCK_QUESTION_COUNT - 1
            ? <button onClick={() => setIndex(index + 1)}>Next</button>
            : <button onClick={() => finishMock(session)}>Submit mock</button>}
        </div>
      )}

      {view.name === 'results' && (
        <div className="card">
          <h2>Mock {view.result.mock} result</h2>
          <p style={{ fontSize: '1.4rem' }}>Score: <strong>{view.result.score} / {view.result.total}</strong> — <span className={view.result.passed ? 'pass' : 'fail'}>{view.result.passed ? 'Pass' : 'Fail'}</span> (need {PASS_MARK} to pass)</p>
          <p className="muted">Time taken: {fmtTime(view.result.timeTakenSeconds)}</p>
          <h3>Per chapter</h3>
          {Object.entries(view.result.chapterScores).sort((a, b) => Number(a[0]) - Number(b[0])).map(([c, s]) => (
            <p key={c}>Chapter {c} — {CHAPTER_NAMES[Number(c)]}: {s.correct}/{s.total}</p>
          ))}
          <h3>Weakest chapters</h3>
          <p>{getWeakTopics(view.result).map((w) => `Chapter ${w.chapter} (${w.correct}/${w.total})`).join(' · ')}</p>
          <h3>Questions you got wrong</h3>
          {getWrongQuestions(view.result).length === 0 && <p>None — perfect score!</p>}
          {getWrongQuestions(view.result).map((q) => {
            const res = view.result.results.find((r) => r.question.id === q.id)!;
            return (
              <div className="wrong" key={q.id}>
                <p><strong>{q.question}</strong></p>
                <p className="correct-answer">Correct answer: {q.correct.map((i) => q.options[i]).join(' and ')}</p>
                <p>Your answer: {res.selected.length ? res.selected.map((i) => q.options[i]).join(' and ') : 'No answer'}</p>
                <p>{q.explanation}</p>
                <p className="muted">Handbook: {q.handbookRef} · Chapter {q.chapter}</p>
              </div>
            );
          })}
          <button onClick={() => setView({ name: 'home' })}>Back to home</button>
        </div>
      )}

      {view.name === 'chapter' && chapterQs.length > 0 && (
        <div className="card">
          <h2>Chapter {view.chapter} practice — {CHAPTER_NAMES[view.chapter]}</h2>
          {!chapterDone ? (
            <>
              <p>Question {chapterIndex + 1} of {chapterQs.length}</p>
              <h3>{chapterQs[chapterIndex].question}</h3>
              {chapterQs[chapterIndex].options.map((opt, i) => {
                const sel = chapterAnswers[chapterQs[chapterIndex].id] ?? [];
                const multi = chapterQs[chapterIndex].type === 'choose_two';
                return (
                  <button key={i} className={`option ${sel.includes(i) ? 'selected' : ''}`} onClick={() => {
                    const next = multi ? (sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i].slice(0, 2)) : [i];
                    setChapterAnswers((a) => ({ ...a, [chapterQs[chapterIndex].id]: next }));
                  }}>{String.fromCharCode(65 + i)}. {opt}</button>
                );
              })}
              <button className="secondary" disabled={chapterIndex === 0} onClick={() => setChapterIndex(chapterIndex - 1)}>Previous</button>
              {chapterIndex < chapterQs.length - 1
                ? <button onClick={() => setChapterIndex(chapterIndex + 1)}>Next</button>
                : <button onClick={() => setChapterDone(true)}>See results</button>}
            </>
          ) : (
            <>
              <p style={{ fontSize: '1.3rem' }}>Score: <strong>{chapterScore} / {chapterQs.length}</strong></p>
              {chapterQs.map((q) => {
                const a = chapterAnswers[q.id] ?? [];
                const ok = a.length === q.correct.length && [...a].sort().join() === [...q.correct].sort().join();
                return (
                  <div className={ok ? '' : 'wrong'} key={q.id}>
                    <p><strong>{q.question}</strong> — {ok ? 'Correct' : 'Wrong'}</p>
                    <p className="correct-answer">Correct: {q.correct.map((i) => q.options[i]).join(' and ')}</p>
                    <p>{q.explanation}</p>
                    <p className="muted">Handbook: {q.handbookRef}</p>
                  </div>
                );
              })}
              <button onClick={() => setView({ name: 'home' })}>Back to home</button>
            </>
          )}
        </div>
      )}

      {view.name === 'review' && (
        <div className="card">
          <h2>Review wrong questions ({wrongBank.length})</h2>
          {wrongBank.length === 0 && <p>No wrong questions recorded yet. Do a mock first.</p>}
          {wrongBank.map((q) => (
            <div className="wrong" key={q.id}>
              <p><strong>{q.question}</strong></p>
              <p className="correct-answer">Correct answer: {q.correct.map((i) => q.options[i]).join(' and ')}</p>
              <p>{q.explanation}</p>
              <p className="muted">Handbook: {q.handbookRef} · Mock {q.mock} · Chapter {q.chapter}</p>
            </div>
          ))}
          <button onClick={() => setView({ name: 'home' })}>Back to home</button>
        </div>
      )}
    </div>
  );
}
