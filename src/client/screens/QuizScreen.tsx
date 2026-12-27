import type { QuizSource, QuizSummary } from '../hooks/useQuiz';
import { useQuiz } from '../hooks/useQuiz';

type QuizScreenProps = {
  source: QuizSource;
  label: string;
  onExit: () => void;
  onFinish: (summary: QuizSummary) => void;
};

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export const QuizScreen = ({ source, label, onExit, onFinish }: QuizScreenProps) => {
  const quiz = useQuiz(source, label, onFinish);

  if (quiz.loadError !== null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-900 p-6 text-center">
        <p className="text-red-400">{quiz.loadError}</p>
        <button
          className="cursor-pointer rounded-full bg-[#d93900] px-5 py-2.5 text-white transition-colors hover:bg-[#c23300]"
          onClick={onExit}
        >
          Back to home
        </button>
      </div>
    );
  }

  if (quiz.questions === null || quiz.question === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-900">
        <p className="animate-pulse text-gray-400">Loading questions…</p>
      </div>
    );
  }

  const question = quiz.question;
  const isTimed = question.timeOut > 0;
  const isLast = quiz.index + 1 >= quiz.total;
  const lastOutcome = quiz.outcomes.at(-1) ?? null;
  const timerPercent =
    quiz.remaining !== null && question.timeOut > 0
      ? Math.max(0, Math.min(100, (quiz.remaining / question.timeOut) * 100))
      : 0;
  const optionsDisabled = quiz.phase === 'submitting' || quiz.phase === 'revealed';

  const optionClass = (option: string): string => {
    if (quiz.phase !== 'revealed' || quiz.result === null) {
      if (option === quiz.selected) {
        return 'border-[#d93900] bg-[#d93900]/10';
      }
      return 'border-gray-700 hover:border-gray-500 hover:bg-gray-800';
    }
    if (option === quiz.result.correct_answer) {
      return 'border-green-500 bg-green-500/10 text-green-300';
    }
    if (option === quiz.selected) {
      return 'border-red-500 bg-red-500/10 text-red-300';
    }
    return 'border-gray-800 text-gray-500';
  };

  const resultMessage = (): string => {
    if (quiz.result === null) return '';
    if (quiz.result.correct) {
      return quiz.result.points > 0
        ? `Correct! +${quiz.result.points} points`
        : "Correct — but time ran out, 0 points";
    }
    if (lastOutcome !== null && lastOutcome.timedOut) {
      return `Time's up — the answer was ${quiz.result.correct_answer}`;
    }
    return `Wrong — the answer was ${quiz.result.correct_answer}`;
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col gap-4 bg-gray-900 p-4 text-gray-100">
      <div className="flex items-center justify-between gap-2 text-sm text-gray-400">
        <button
          className="cursor-pointer transition-colors hover:text-white"
          onClick={onExit}
        >
          Exit
        </button>
        <span className="truncate">{label}</span>
        <span className="shrink-0 font-mono">
          {quiz.index + 1} / {quiz.total}
        </span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-gray-800">
        <div
          className="h-full rounded-full bg-[#d93900] transition-all duration-300"
          style={{ width: `${(quiz.index / quiz.total) * 100}%` }}
        />
      </div>

      {quiz.submitError !== null && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {quiz.submitError}
        </div>
      )}

      <div className="flex flex-col gap-4 rounded-2xl border border-gray-800 bg-gray-800/40 p-4">
        <h1 className="text-lg font-semibold leading-snug">{question.question}</h1>
        {question.imageURL !== '' && (
          <img
            src={question.imageURL}
            alt=""
            className="max-h-48 w-full rounded-lg object-contain"
          />
        )}

        {isTimed && quiz.phase === 'ready' && (
          <button
            className="w-full cursor-pointer rounded-xl bg-[#d93900] px-4 py-3 font-semibold text-white transition-colors hover:bg-[#c23300]"
            onClick={quiz.start}
          >
            Start — {question.timeOut}s
          </button>
        )}

        {quiz.phase === 'running' && quiz.remaining !== null && (
          <div className="w-full">
            <div className="mb-1 flex justify-between text-sm text-gray-400">
              <span>Time left</span>
              <span className="font-mono text-yellow-400">{quiz.remaining}s</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-gray-800">
              <div
                className="h-full rounded-full bg-yellow-400 transition-[width] duration-200"
                style={{ width: `${timerPercent}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {question.options.map((option, i) => (
            <button
              key={`${i}-${option}`}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors disabled:cursor-default ${optionClass(option)}`}
              disabled={optionsDisabled}
              onClick={() => quiz.select(option)}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-800 text-sm font-bold text-gray-300">
                {LETTERS[i] ?? ''}
              </span>
              <span>{option}</span>
            </button>
          ))}
        </div>
      </div>

      {quiz.phase === 'revealed' && quiz.result !== null ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-gray-700 bg-gray-800/60 p-4">
          <p
            className={`font-semibold ${
              quiz.result.correct ? 'text-green-400' : 'text-red-400'
            }`}
          >
            {resultMessage()}
          </p>
          <div className="flex flex-wrap gap-4 text-sm text-gray-400">
            <span>Streak {quiz.result.stats.current_streak}</span>
            <span>Score {quiz.result.stats.lifetime_score}</span>
            <span>Set {quiz.result.progress.user_score}</span>
          </div>
          <button
            className="cursor-pointer rounded-xl bg-[#d93900] px-4 py-3 font-semibold text-white transition-colors hover:bg-[#c23300]"
            onClick={quiz.next}
          >
            {isLast ? 'See results' : 'Next question'}
          </button>
        </div>
      ) : quiz.phase === 'submitting' ? (
        <p className="animate-pulse text-center text-gray-400">Checking…</p>
      ) : quiz.phase === 'running' || !isTimed ? (
        <button
          className="cursor-pointer rounded-xl border border-gray-600 px-4 py-3 font-semibold transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={quiz.selected === null}
          onClick={() => void quiz.submit(false)}
        >
          Submit
        </button>
      ) : null}
    </div>
  );
};
