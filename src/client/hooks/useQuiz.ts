import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AnswerResponse,
  QuestionPayload,
  UserStats,
} from '../../shared/schema';
import { fetchDaily, fetchQuestions, postAnswer } from '../lib/api';

export type QuizSource = { kind: 'set'; setId: number } | { kind: 'daily' };

export type QuizOutcome = {
  question: string;
  selected: string;
  correctAnswer: string;
  correct: boolean;
  points: number;
  timedOut: boolean;
};

export type QuizSummary = {
  title: string;
  correct: number;
  total: number;
  points: number;
  stats: UserStats | null;
  answers: QuizOutcome[];
};

type Phase = 'ready' | 'running' | 'submitting' | 'revealed';

export const useQuiz = (
  source: QuizSource,
  label: string,
  onFinish: (summary: QuizSummary) => void
) => {
  const [questions, setQuestions] = useState<QuestionPayload[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [selected, setSelected] = useState<string | null>(null);
  const [result, setResult] = useState<AnswerResponse | null>(null);
  const [outcomes, setOutcomes] = useState<QuizOutcome[]>([]);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const sourceRef = useRef(source);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const src = sourceRef.current;
        const response =
          src.kind === 'daily' ? await fetchDaily() : await fetchQuestions(src.setId);
        if (cancelled) return;
        if (response.questions.length === 0) {
          setLoadError(
            src.kind === 'daily'
              ? 'No new questions right now — check back later.'
              : 'This set has no questions.'
          );
          return;
        }
        setQuestions(response.questions);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load questions');
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const question: QuestionPayload | null =
    questions !== null && index < questions.length ? questions[index] ?? null : null;

  const submit = useCallback(
    async (timedOut: boolean) => {
      if (busyRef.current) return;
      if (phase !== 'running') return;
      const current =
        questions !== null && index < questions.length ? questions[index] ?? null : null;
      if (current === null) return;
      busyRef.current = true;
      setSubmitError(null);
      setPhase('submitting');
      try {
        const response = await postAnswer({
          setId: current.set_id,
          questionIndex: current.set_index,
          choice: selected ?? '',
          timed_out: timedOut,
        });
        setResult(response);
        setOutcomes((prev) => [
          ...prev,
          {
            question: current.question,
            selected: selected ?? '',
            correctAnswer: response.correct_answer,
            correct: response.correct,
            points: response.points,
            timedOut,
          },
        ]);
        setPhase('revealed');
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Failed to submit answer');
        setDeadline(null);
        setPhase('ready');
      } finally {
        busyRef.current = false;
      }
    },
    [phase, questions, index, selected]
  );

  useEffect(() => {
    if (phase !== 'running' || deadline === null) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) {
        void submit(true);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [phase, deadline, submit]);

  const start = useCallback(() => {
    if (question === null) return;
    setNow(Date.now());
    setDeadline(question.timeOut > 0 ? Date.now() + question.timeOut * 1000 : null);
    setPhase('running');
  }, [question]);

  const select = useCallback(
    (choice: string) => {
      if (phase === 'running') setSelected(choice);
    },
    [phase]
  );

  const next = useCallback(() => {
    if (questions === null) return;
    if (index + 1 >= questions.length) {
      onFinish({
        title: label,
        correct: outcomes.filter((outcome) => outcome.correct).length,
        total: outcomes.length,
        points: outcomes.reduce((sum, outcome) => sum + outcome.points, 0),
        stats: result !== null ? result.stats : null,
        answers: outcomes,
      });
      return;
    }
    setIndex((prev) => prev + 1);
    setSelected(null);
    setResult(null);
    setPhase('ready');
    setDeadline(null);
    setSubmitError(null);
  }, [questions, index, outcomes, result, label, onFinish]);

  const remaining =
    deadline !== null && phase !== 'ready'
      ? Math.max(0, Math.ceil((deadline - now) / 1000))
      : null;

  return {
    questions,
    loadError,
    index,
    total: questions !== null ? questions.length : 0,
    question,
    phase,
    selected,
    result,
    outcomes,
    remaining,
    submitError,
    start,
    select,
    submit,
    next,
  };
};
