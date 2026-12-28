import type { QuizSummary } from '../hooks/useQuiz';

type ResultsScreenProps = {
  summary: QuizSummary;
  onHome: () => void;
  onRetry: () => void;
};

export const ResultsScreen = ({ summary, onHome, onRetry }: ResultsScreenProps) => {
  const percent =
    summary.total > 0 ? Math.round((summary.correct / summary.total) * 100) : 0;
  return (
    <div className="flex min-h-screen flex-col items-center gap-6 bg-gray-900 p-6 text-center text-gray-100">
      <div className="mt-6">
        <p className="text-sm uppercase tracking-wide text-gray-400">{summary.title}</p>
        <h1 className="mt-2 text-4xl font-bold">
          {summary.correct} / {summary.total}
        </h1>
        <p className="mt-1 text-gray-400">{percent}% correct</p>
      </div>

      <div className="rounded-2xl border border-gray-700 bg-gray-800/60 px-6 py-4">
        <p className="text-2xl font-bold text-orange-400">+{summary.points} points</p>
        {summary.stats !== null && (
          <div className="mt-2 flex flex-wrap justify-center gap-4 text-sm text-gray-400">
            <span>Streak {summary.stats.current_streak}</span>
            <span>Best {summary.stats.best_streak}</span>
            <span>Total {summary.stats.lifetime_score}</span>
          </div>
        )}
      </div>

      {summary.answers.length > 0 && (
        <div className="flex w-full max-w-md flex-col gap-2 text-left">
          {summary.answers.map((answer, index) => (
            <div
              key={index}
              className="rounded-xl border border-gray-800 bg-gray-800/40 p-3 text-sm"
            >
              <p className="font-medium leading-snug text-gray-200">{answer.question}</p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span
                  className={
                    answer.correct
                      ? 'font-semibold text-green-400'
                      : 'font-semibold text-red-400'
                  }
                >
                  {answer.timedOut
                    ? 'Timed out'
                    : answer.correct
                      ? 'Correct'
                      : `Your answer: ${answer.selected === '' ? '—' : answer.selected}`}
                </span>
                {!answer.correct && (
                  <span className="text-gray-400">Answer: {answer.correctAnswer}</span>
                )}
                <span className="font-semibold text-orange-400">+{answer.points}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-3 pb-4">
        <button
          className="cursor-pointer rounded-full border border-gray-600 px-5 py-2.5 transition-colors hover:bg-gray-800"
          onClick={onRetry}
        >
          Play again
        </button>
        <button
          className="cursor-pointer rounded-full bg-[#d93900] px-5 py-2.5 text-white transition-colors hover:bg-[#c23300]"
          onClick={onHome}
        >
          Home
        </button>
      </div>
    </div>
  );
};
