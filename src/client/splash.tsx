import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => {
  const username = context.username;
  return (
    <div className="flex min-h-screen flex-col items-center justify-between bg-gray-900 px-6 py-8 text-gray-100">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
        <span className="rounded-full border border-orange-500/40 bg-orange-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-orange-400">
          Quiz game for Reddit
        </span>
        <h1 className="text-3xl font-bold tracking-tight">chronicle-shift</h1>
        <p className="max-w-xs text-sm leading-relaxed text-gray-400">
          Explore topic domains, race the clock, keep your streak alive, and
          climb your subreddit&apos;s leaderboard. A fresh Daily Mix awaits.
        </p>
        {username !== undefined && username !== '' && (
          <p className="text-sm text-gray-300">
            Welcome back, <span className="font-semibold">{username}</span>
          </p>
        )}
        <button
          className="mt-2 flex cursor-pointer items-center justify-center rounded-full bg-[#d93900] px-8 py-3 text-base font-semibold text-white transition-colors hover:bg-[#c23300]"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          Tap to Play
        </button>
      </div>
      <footer className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-gray-500">
        <span>Timed quizzes</span>
        <span>·</span>
        <span>Daily Mix</span>
        <span>·</span>
        <span>Leaderboard</span>
      </footer>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
