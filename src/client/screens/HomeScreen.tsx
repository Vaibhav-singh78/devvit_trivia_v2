import type { Domain, InitResponse } from '../../shared/schema';
import { PageBackground } from '../components/PageBackground';
import { mediaSrc } from '../lib/media';

type HomeScreenProps = {
  init: InitResponse;
  isGuest: boolean;
  onOpenDomain: (domain: Domain) => void;
  onPlayDaily: () => void;
  onContribute: () => void;
  onModerate: () => void;
};

const Stat = ({ label, value }: { label: string; value: string | number }) => (
  <div className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm">
    <span className="text-gray-400">{label} </span>
    <span className="font-semibold text-gray-100">{value}</span>
  </div>
);

const sectionTitle = 'text-sm font-semibold uppercase tracking-wide text-gray-400';

export const HomeScreen = ({
  init,
  isGuest,
  onOpenDomain,
  onPlayDaily,
  onContribute,
  onModerate,
}: HomeScreenProps) => {
  const stats = init.stats;
  const domainTitles = new Map(init.domains.map((domain) => [domain.id, domain.title]));
  return (
    <PageBackground>
      <header className="border-b border-gray-800/80 bg-gray-950/40 p-4 backdrop-blur-sm">
        <h1 className="text-xl font-bold">Hey {init.username}</h1>
        <div className="mt-3 flex flex-wrap gap-2">
          <Stat label="Rank" value={init.rank !== null ? `#${init.rank}` : '—'} />
          <Stat label="Score" value={stats !== null ? stats.lifetime_score : 0} />
          <Stat label="Streak" value={stats !== null ? stats.current_streak : 0} />
          <Stat label="Best" value={stats !== null ? stats.best_streak : 0} />
          <Stat label="Games" value={stats !== null ? stats.games_played : 0} />
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
        {isGuest && (
          <p className="rounded-xl border border-orange-500/40 bg-orange-500/10 px-4 py-3 text-sm text-orange-200">
            You&apos;re browsing as a guest. Log in to Reddit to play quizzes,
            keep streaks, and appear on the leaderboard.
          </p>
        )}

        <button
          className="flex cursor-pointer flex-col items-start gap-1 rounded-2xl border border-orange-500/40 bg-gradient-to-br from-orange-600/30 to-gray-800 p-5 text-left transition-colors enabled:hover:border-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isGuest}
          onClick={onPlayDaily}
        >
          <span className="text-lg font-bold">Daily Mix</span>
          <span className="text-sm text-gray-300">
            Fresh questions added in the last 10 days, newest first.
          </span>
          <span className="mt-2 text-sm font-semibold text-orange-400">
            {isGuest ? 'Log in to play' : 'Play'}
          </span>
        </button>

        <button
          className="flex cursor-pointer items-center justify-between rounded-xl border border-gray-700 bg-gray-800/60 px-4 py-3 text-left transition-colors enabled:hover:border-gray-500 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isGuest}
          onClick={onContribute}
        >
          <span>
            <span className="font-semibold">Contribute</span>
            <span className="ml-2 text-sm text-gray-400">
              {isGuest ? 'Log in to contribute' : 'Add a question, set or domain'}
            </span>
          </span>
          <span className="text-gray-500">→</span>
        </button>

        {init.isMod && (
          <button
            className="flex cursor-pointer items-center justify-between rounded-xl border border-gray-700 bg-gray-800/60 px-4 py-3 text-left transition-colors hover:border-gray-500"
            onClick={onModerate}
          >
            <span>
              <span className="font-semibold">Moderation</span>
              <span className="ml-2 text-sm text-gray-400">
                Review and remove user contributions
              </span>
            </span>
            <span className="text-gray-500">→</span>
          </button>
        )}

        <section className="flex flex-col gap-2">
          <h2 className={sectionTitle}>Top players</h2>
          {init.top.length === 0 ? (
            <p className="text-sm text-gray-500">No scores yet — be the first.</p>
          ) : (
            <ol className="flex flex-col gap-1">
              {init.top.map((entry) => (
                <li
                  key={entry.user_id}
                  className="flex items-center justify-between rounded-lg bg-gray-800/60 px-3 py-2 text-sm"
                >
                  <span className="text-gray-400">#{entry.rank}</span>
                  <span className="mx-2 flex-1 truncate text-gray-200">{entry.user_id}</span>
                  <span className="font-semibold text-orange-400">{entry.score}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {stats !== null && stats.by_domain.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className={sectionTitle}>By domain</h2>
            <div className="flex flex-col gap-1">
              {stats.by_domain.map((entry) => (
                <div
                  key={entry.domain_id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-gray-800/60 px-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate text-gray-200">
                    {domainTitles.get(entry.domain_id) ?? `Domain #${entry.domain_id}`}
                  </span>
                  <span className="shrink-0 text-xs text-gray-400">
                    {entry.correct} correct · {entry.wrong} wrong
                  </span>
                  <span className="shrink-0 font-semibold text-orange-400">
                    {entry.score}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-2">
          <h2 className={sectionTitle}>Domains</h2>
          <div className="grid grid-cols-2 gap-3">
            {init.domains.map((domain) => (
              <button
                key={domain.id}
                className="flex cursor-pointer flex-col gap-1 rounded-xl border border-gray-700 bg-gray-800/60 p-4 text-left transition-colors hover:border-gray-500"
                onClick={() => onOpenDomain(domain)}
              >
                {domain.image_url !== '' && (
                  <img
                    src={mediaSrc(domain.image_url)}
                    alt=""
                    className="mb-1 h-10 w-10 rounded-lg object-contain"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                <span className="font-semibold">{domain.title}</span>
                <span className="text-xs text-gray-400 line-clamp-2">{domain.desc}</span>
              </button>
            ))}
          </div>
        </section>
      </main>
    </PageBackground>
  );
};
