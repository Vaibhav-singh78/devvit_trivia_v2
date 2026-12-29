import { useEffect, useState } from 'react';
import type {
  SubmissionKind,
  SubmissionRecord,
} from '../../shared/schema';
import {
  fetchModQueue,
  postModRemove,
  postModRestore,
} from '../lib/api';

type ModScreenProps = {
  onBack: () => void;
};

const secondaryButton =
  'cursor-pointer rounded-full border border-gray-700 px-4 py-2 text-sm text-gray-300 transition-colors hover:border-gray-500 disabled:opacity-50';
const dangerButton =
  'cursor-pointer rounded-full bg-[#d93900] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#c23300] disabled:opacity-50';

const kindLabels: Record<SubmissionKind, string> = {
  domain: 'Category',
  set: 'Question set',
  question: 'Question',
};

const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong';

export const ModScreen = ({ onBack }: ModScreenProps) => {
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const response = await fetchModQueue();
        if (!cancelled) setSubmissions(response.submissions);
      } catch (err) {
        if (!cancelled) setError(toMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const remove = async (record: SubmissionRecord): Promise<void> => {
    setBusyId(record.id);
    setError(null);
    setNotice(null);
    try {
      const result = await postModRemove(record.id);
      setSubmissions((prev) =>
        prev.map((entry) =>
          entry.id === result.id ? { ...entry, status: result.status } : entry
        )
      );
      setNotice(
        result.comment_removed
          ? `Removed "${record.title}" and deleted its Reddit comment.`
          : `Removed "${record.title}" from the app. Its Reddit comment could not be deleted — it may already be gone.`
      );
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setConfirmingId(null);
      setBusyId(null);
    }
  };

  const restore = async (record: SubmissionRecord): Promise<void> => {
    setBusyId(record.id);
    setError(null);
    setNotice(null);
    try {
      const result = await postModRestore(record.id);
      setSubmissions((prev) =>
        prev.map((entry) =>
          entry.id === result.id ? { ...entry, status: result.status } : entry
        )
      );
      setNotice(`"${record.title}" is playable again (the Reddit comment stays deleted).`);
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gray-900 text-gray-100">
      <header className="flex items-center gap-3 border-b border-gray-800 p-4">
        <button className={secondaryButton} onClick={onBack}>
          ← Back
        </button>
        <h1 className="text-xl font-bold">Moderation</h1>
      </header>

      <main className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="text-sm text-gray-400">
          User contributions go live immediately. Removing one hides it from play
          and deletes its public comment; restoring makes it playable again.
        </p>

        {error !== null && (
          <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </p>
        )}
        {notice !== null && (
          <p className="rounded-xl border border-green-500/40 bg-green-500/10 px-4 py-3 text-sm text-green-300">
            {notice}
          </p>
        )}

        {loading ? (
          <p className="animate-pulse text-sm text-gray-400">Loading submissions…</p>
        ) : submissions.length === 0 ? (
          <p className="text-sm text-gray-500">No user contributions yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {submissions.map((record) => {
              const removed = record.status === 'removed';
              const busy = busyId !== null;
              return (
                <li
                  key={record.id}
                  className={`flex flex-col gap-2 rounded-xl border border-gray-700 bg-gray-800/60 p-4 ${
                    removed ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                    <span className="rounded-full bg-gray-700 px-2 py-0.5 font-semibold uppercase tracking-wide text-gray-200">
                      {kindLabels[record.kind]}
                    </span>
                    <span>
                      {record.username !== null ? `u/${record.username}` : 'unknown author'}
                    </span>
                    <span>·</span>
                    <span>{new Date(record.created_at).toLocaleString()}</span>
                    <span>·</span>
                    <span className={removed ? 'text-red-400' : 'text-green-400'}>
                      {removed ? 'Removed' : 'Visible'}
                    </span>
                  </div>

                  <p className="break-words text-sm font-semibold text-gray-100">
                    {record.title}
                  </p>

                  {confirmingId === record.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm text-gray-300">
                        Remove from play and delete its Reddit comment?
                      </span>
                      <button
                        className={dangerButton}
                        disabled={busy}
                        onClick={() => void remove(record)}
                      >
                        {busyId === record.id ? 'Removing…' : 'Confirm remove'}
                      </button>
                      <button
                        className={secondaryButton}
                        disabled={busy}
                        onClick={() => setConfirmingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : removed ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        className={secondaryButton}
                        disabled={busy}
                        onClick={() => void restore(record)}
                      >
                        {busyId === record.id ? 'Restoring…' : 'Restore in app'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        className={secondaryButton}
                        disabled={busy}
                        onClick={() => setConfirmingId(record.id)}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
};
