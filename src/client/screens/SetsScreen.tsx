import { useEffect, useState } from 'react';
import type { Domain, QuestionSet } from '../../shared/schema';
import { PageBackground } from '../components/PageBackground';
import { fetchDomains, fetchSets } from '../lib/api';
import { mediaSrc } from '../lib/media';

type SetsScreenProps = {
  domain: Domain;
  isGuest: boolean;
  onBack: () => void;
  onOpenDomain: (domain: Domain) => void;
  onPlay: (set: QuestionSet) => void;
};

const sectionTitle = 'text-sm font-semibold uppercase tracking-wide text-gray-400';

export const SetsScreen = ({
  domain,
  isGuest,
  onBack,
  onOpenDomain,
  onPlay,
}: SetsScreenProps) => {
  const [sets, setSets] = useState<QuestionSet[] | null>(null);
  const [completed, setCompleted] = useState<number[]>([]);
  const [children, setChildren] = useState<Domain[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [setsResponse, domainsResponse] = await Promise.all([
          fetchSets(domain.id),
          fetchDomains(domain.id),
        ]);
        if (!cancelled) {
          setSets(setsResponse.sets);
          setCompleted(setsResponse.completed);
          setChildren(domainsResponse.domains);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load sets');
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [domain.id]);

  return (
    <PageBackground>
      <header className="flex items-center gap-3 border-b border-gray-800/80 bg-gray-950/40 p-4 backdrop-blur-sm">
        <button
          className="cursor-pointer text-gray-400 transition-colors hover:text-white"
          onClick={onBack}
        >
          Back
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{domain.title}</h1>
          <p className="truncate text-xs text-gray-400">{domain.desc}</p>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {isGuest && (
          <p className="rounded-xl border border-orange-500/40 bg-orange-500/10 px-4 py-3 text-sm text-orange-200">
            Log in to Reddit to play question sets and earn points.
          </p>
        )}
        {error !== null && <p className="text-red-400">{error}</p>}
        {sets === null && error === null && (
          <p className="animate-pulse text-gray-400">Loading…</p>
        )}

        {children !== null && children.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className={sectionTitle}>Categories</h2>
            <div className="grid grid-cols-2 gap-3">
              {children.map((child) => (
                <button
                  key={child.id}
                  className="flex cursor-pointer flex-col gap-1 rounded-xl border border-gray-700 bg-gray-800/60 p-4 text-left transition-colors hover:border-gray-500"
                  onClick={() => onOpenDomain(child)}
                >
                  {child.image_url !== '' && (
                    <img
                      src={mediaSrc(child.image_url)}
                      alt=""
                      className="mb-1 h-10 w-10 rounded-lg object-contain"
                      onError={(event) => {
                        event.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <span className="font-semibold">{child.title}</span>
                  <span className="text-xs text-gray-400 line-clamp-2">{child.desc}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {sets !== null && sets.length === 0 && (
          <p className="text-gray-500">No sets in this domain yet.</p>
        )}
        {sets !== null && sets.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className={sectionTitle}>Question sets</h2>
            {sets.map((set) => (
              <button
                key={set.set_id}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-gray-700 bg-gray-800/60 p-4 text-left transition-colors enabled:hover:border-gray-500 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isGuest}
                onClick={() => onPlay(set)}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-2 font-semibold">
                    <span className="truncate">{set.title}</span>
                    {completed.includes(set.set_id) && (
                      <span className="shrink-0 rounded-full border border-green-500/40 bg-green-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-green-400">
                        Completed
                      </span>
                    )}
                  </span>
                  <span className="text-sm text-gray-400">{set.desc}</span>
                  <span className="text-xs text-orange-400">
                    {isGuest ? 'Log in to play' : `${set.no_of_question} questions`}
                  </span>
                </div>
                {set.image_url !== '' && (
                  <img
                    src={mediaSrc(set.image_url)}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-lg object-contain"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                )}
              </button>
            ))}
          </section>
        )}
      </main>
    </PageBackground>
  );
};
