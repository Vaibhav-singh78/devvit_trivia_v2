import { useEffect, useState } from 'react';
import type { Domain, QuestionSet } from '../../shared/schema';
import { fetchDomains, fetchSets } from '../lib/api';

type SetsScreenProps = {
  domain: Domain;
  onBack: () => void;
  onOpenDomain: (domain: Domain) => void;
  onPlay: (set: QuestionSet) => void;
};

const sectionTitle = 'text-sm font-semibold uppercase tracking-wide text-gray-400';

export const SetsScreen = ({
  domain,
  onBack,
  onOpenDomain,
  onPlay,
}: SetsScreenProps) => {
  const [sets, setSets] = useState<QuestionSet[] | null>(null);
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
    <div className="flex min-h-screen flex-col bg-gray-900 text-gray-100">
      <header className="flex items-center gap-3 border-b border-gray-800 p-4">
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
                      src={child.image_url}
                      alt=""
                      className="mb-1 h-10 w-10 rounded-lg object-contain"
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
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-gray-700 bg-gray-800/60 p-4 text-left transition-colors hover:border-gray-500"
                onClick={() => onPlay(set)}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-semibold">{set.title}</span>
                  <span className="text-sm text-gray-400">{set.desc}</span>
                  <span className="text-xs text-orange-400">
                    {set.no_of_question} questions
                  </span>
                </div>
                {set.image_url !== '' && (
                  <img
                    src={set.image_url}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-lg object-contain"
                  />
                )}
              </button>
            ))}
          </section>
        )}
      </main>
    </div>
  );
};
