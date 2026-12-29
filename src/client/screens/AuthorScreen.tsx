import { useEffect, useState } from 'react';
import type { Domain, InitResponse, QuestionSet } from '../../shared/schema';
import {
  fetchAuthoringDomains,
  fetchSets,
  postCreateDomain,
  postCreateQuestion,
  postCreateSet,
} from '../lib/api';

type AuthorScreenProps = {
  init: InitResponse;
  onBack: () => void;
  onPlaySet: (setId: number, label: string) => void;
};

const inputClass =
  'w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-gray-100 outline-none focus:border-orange-500';
const primaryButton =
  'cursor-pointer rounded-full bg-[#d93900] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#c23300] disabled:opacity-50';
const secondaryButton =
  'cursor-pointer rounded-full border border-gray-700 px-4 py-2 text-sm text-gray-300 transition-colors hover:border-gray-500';
const sectionTitle = 'text-sm font-semibold uppercase tracking-wide text-gray-400';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong';

export const AuthorScreen = ({ init, onBack, onPlaySet }: AuthorScreenProps) => {
  const isGuest = init.username === 'guest';
  const [domains, setDomains] = useState<Domain[]>(init.domains);
  const [domainId, setDomainId] = useState<number | null>(null);
  const [newDomainMode, setNewDomainMode] = useState(false);
  const [parentId, setParentId] = useState(0);
  const [domainTitle, setDomainTitle] = useState('');
  const [domainDesc, setDomainDesc] = useState('');
  const [domainImage, setDomainImage] = useState('');

  const [sets, setSets] = useState<QuestionSet[]>([]);
  const [setId, setSetId] = useState<number | null>(null);
  const [newSetMode, setNewSetMode] = useState(false);
  const [setTitle, setSetTitle] = useState('');
  const [setDesc, setSetDesc] = useState('');
  const [setImage, setSetImage] = useState('');

  const [questionText, setQuestionText] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [timeOut, setTimeOut] = useState('30');
  const [level, setLevel] = useState('1');
  const [questionImage, setQuestionImage] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [playable, setPlayable] = useState<{ setId: number; label: string } | null>(null);

  useEffect(() => {
    if (isGuest) return;
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetchAuthoringDomains();
        if (!cancelled) setDomains(response.domains);
      } catch {
        // Keep the root domains from init if the full tree can't be loaded.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [isGuest]);

  if (isGuest) {
    return (
      <div className="flex min-h-screen flex-col bg-gray-900 text-gray-100">
        <header className="flex items-center gap-3 border-b border-gray-800 p-4">
          <button className={secondaryButton} onClick={onBack}>
            ← Back
          </button>
          <h1 className="text-xl font-bold">Contribute</h1>
        </header>
        <main className="flex flex-1 items-center justify-center p-6">
          <p className="text-gray-400">Log in to contribute questions, sets and domains.</p>
        </main>
      </div>
    );
  }

  const selectDomain = async (id: number) => {
    setDomainId(id);
    setSetId(null);
    setSets([]);
    setNewSetMode(false);
    setError(null);
    setSuccess(null);
    setPlayable(null);
    try {
      const response = await fetchSets(id);
      setSets(response.sets);
    } catch (err) {
      setError(toMessage(err));
    }
  };

  const submitNewDomain = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await postCreateDomain({
        parent_id: parentId,
        title: domainTitle.trim(),
        desc: domainDesc.trim(),
        image_url: domainImage.trim(),
      });
      setDomains((prev) => [...prev, response.domain]);
      setNewDomainMode(false);
      setParentId(0);
      setDomainTitle('');
      setDomainDesc('');
      setDomainImage('');
      await selectDomain(response.domain.id);
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitNewSet = async () => {
    if (domainId === null) return;
    setBusy(true);
    setError(null);
    try {
      const response = await postCreateSet({
        domain_id: domainId,
        title: setTitle.trim(),
        desc: setDesc.trim(),
        image_url: setImage.trim(),
      });
      setSets((prev) => [...prev, response.set]);
      setSetId(response.set.set_id);
      setNewSetMode(false);
      setSetTitle('');
      setSetDesc('');
      setSetImage('');
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const setOptionAt = (index: number, value: string) => {
    setOptions((prev) => prev.map((option, i) => (i === index ? value : option)));
  };

  const removeOptionAt = (index: number) => {
    setOptions((prev) => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)));
    setCorrectIndex((prev) => {
      if (index === prev) return 0;
      if (index < prev) return prev - 1;
      return prev;
    });
  };

  const submitQuestion = async () => {
    if (setId === null) return;
    const optionValues = options.map((option) => option.trim());
    const parsedTimeOut = Number(timeOut);
    const parsedLevel = Number(level);
    if (questionText.trim().length === 0) {
      setError('Question text is required');
      return;
    }
    if (optionValues.some((option) => option.length === 0)) {
      setError('Fill in every option');
      return;
    }
    if (new Set(optionValues).size !== optionValues.length) {
      setError('Options must be unique');
      return;
    }
    if (!Number.isInteger(parsedTimeOut) || parsedTimeOut < 0 || parsedTimeOut > 600) {
      setError('Timer must be a whole number of seconds between 0 and 600');
      return;
    }
    if (!Number.isInteger(parsedLevel) || parsedLevel < 1 || parsedLevel > 10) {
      setError('Pick a level between 1 and 10');
      return;
    }

    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await postCreateQuestion({
        setId,
        question: questionText.trim(),
        options: optionValues,
        correct: optionValues[correctIndex] ?? '',
        image_url: questionImage.trim(),
        timeOut: parsedTimeOut,
        level: parsedLevel,
      });
      const selected = sets.find((row) => row.set_id === setId);
      const label = selected?.title ?? 'your set';
      setSets((prev) =>
        prev.map((row) =>
          row.set_id === setId ? { ...row, no_of_question: response.no_of_question } : row
        )
      );
      setSuccess(
        `Question added to “${label}” — playable right away and posted as your public comment.`
      );
      setPlayable({ setId, label });
      setQuestionText('');
      setOptions(['', '', '', '']);
      setCorrectIndex(0);
      setQuestionImage('');
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gray-900 text-gray-100">
      <header className="flex items-center gap-3 border-b border-gray-800 p-4">
        <button className={secondaryButton} onClick={onBack}>
          ← Back
        </button>
        <h1 className="text-xl font-bold">Contribute</h1>
      </header>

      <main className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
        <p className="rounded-lg border border-gray-700 bg-gray-800/40 px-3 py-2 text-xs text-gray-400">
          Every submission is posted publicly as a comment from your Reddit account on
          this post, so other players can see and report it. Don&apos;t include
          personal information.
        </p>
        {error !== null && (
          <p className="rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
        {success !== null && (
          <div className="flex flex-col gap-3 rounded-lg border border-green-900 bg-green-950/40 px-3 py-2 text-sm text-green-400">
            <span>{success}</span>
            {playable !== null && (
              <button
                className={`${primaryButton} self-start`}
                onClick={() => onPlaySet(playable.setId, playable.label)}
              >
                Play “{playable.label}”
              </button>
            )}
          </div>
        )}

        <section className="flex flex-col gap-3">
          <h2 className={sectionTitle}>1 · Domain</h2>
          {newDomainMode ? (
            <div className="flex flex-col gap-2 rounded-xl border border-gray-800 bg-gray-800/40 p-3">
              <input
                className={inputClass}
                placeholder="Domain title (e.g. Geography)"
                value={domainTitle}
                onChange={(event) => setDomainTitle(event.target.value)}
                maxLength={80}
              />
              <input
                className={inputClass}
                placeholder="Short description (optional)"
                value={domainDesc}
                onChange={(event) => setDomainDesc(event.target.value)}
                maxLength={500}
              />
              <select
                className={inputClass}
                value={parentId}
                onChange={(event) => {
                  const id = Number(event.target.value);
                  setParentId(Number.isInteger(id) && id >= 0 ? id : 0);
                }}
                aria-label="Parent domain"
              >
                <option value={0}>Top-level domain (no parent)</option>
                {domains.map((domain) => (
                  <option key={domain.id} value={domain.id}>
                    Under: {domain.title}
                  </option>
                ))}
              </select>
              <input
                className={inputClass}
                placeholder="Image path (optional) — e.g. domains/foo.png"
                value={domainImage}
                onChange={(event) => setDomainImage(event.target.value)}
                maxLength={500}
              />
              <div className="flex gap-2">
                <button
                  className={primaryButton}
                  disabled={busy || domainTitle.trim().length === 0}
                  onClick={() => void submitNewDomain()}
                >
                  Create domain
                </button>
                <button
                  className={secondaryButton}
                  onClick={() => {
                    setNewDomainMode(false);
                    setError(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <select
                className={`${inputClass} flex-1`}
                value={domainId ?? ''}
                onChange={(event) => {
                  const id = Number(event.target.value);
                  if (Number.isInteger(id) && id > 0) void selectDomain(id);
                }}
              >
                <option value="" disabled>
                  Choose a domain…
                </option>
                {domains.map((domain) => (
                  <option key={domain.id} value={domain.id}>
                    {domain.title}
                  </option>
                ))}
              </select>
              <button className={secondaryButton} onClick={() => setNewDomainMode(true)}>
                ＋ New
              </button>
            </div>
          )}
        </section>

        {domainId !== null && (
          <section className="flex flex-col gap-3">
            <h2 className={sectionTitle}>2 · Set</h2>
            {newSetMode ? (
              <div className="flex flex-col gap-2 rounded-xl border border-gray-800 bg-gray-800/40 p-3">
                <input
                  className={inputClass}
                  placeholder="Set title (e.g. Capital Cities)"
                  value={setTitle}
                  onChange={(event) => setSetTitle(event.target.value)}
                  maxLength={80}
                />
                <input
                  className={inputClass}
                  placeholder="Short description (optional)"
                  value={setDesc}
                  onChange={(event) => setSetDesc(event.target.value)}
                  maxLength={500}
                />
                <input
                  className={inputClass}
                  placeholder="Image path (optional) — e.g. sets/foo.png"
                  value={setImage}
                  onChange={(event) => setSetImage(event.target.value)}
                  maxLength={500}
                />
                <div className="flex gap-2">
                  <button
                    className={primaryButton}
                    disabled={busy || setTitle.trim().length === 0}
                    onClick={() => void submitNewSet()}
                  >
                    Create set
                  </button>
                  <button
                    className={secondaryButton}
                    onClick={() => {
                      setNewSetMode(false);
                      setError(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <select
                  className={`${inputClass} flex-1`}
                  value={setId ?? ''}
                  onChange={(event) => {
                    const id = Number(event.target.value);
                    if (Number.isInteger(id) && id > 0) {
                      setSetId(id);
                      setError(null);
                      setSuccess(null);
                      setPlayable(null);
                    }
                  }}
                >
                  <option value="" disabled>
                    {sets.length === 0 ? 'No sets yet — create one' : 'Choose a set…'}
                  </option>
                  {sets.map((set) => (
                    <option key={set.set_id} value={set.set_id}>
                      {set.title} ({set.no_of_question})
                    </option>
                  ))}
                </select>
                <button className={secondaryButton} onClick={() => setNewSetMode(true)}>
                  ＋ New
                </button>
              </div>
            )}
          </section>
        )}

        {setId !== null && (
          <section className="flex flex-col gap-3">
            <h2 className={sectionTitle}>3 · Question</h2>
            <textarea
              className={`${inputClass} min-h-20`}
              placeholder="Type the question…"
              value={questionText}
              onChange={(event) => setQuestionText(event.target.value)}
              maxLength={500}
            />
            <div className="flex flex-col gap-2">
              {options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct-option"
                    className="accent-orange-500"
                    checked={correctIndex === index}
                    onChange={() => setCorrectIndex(index)}
                    aria-label={`Mark option ${index + 1} correct`}
                  />
                   <input
                    className={inputClass}
                    placeholder={`Option ${index + 1}${index === 0 ? ' (correct by default)' : ''}`}
                    value={option}
                    onChange={(event) => setOptionAt(index, event.target.value)}
                    maxLength={200}
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      className="shrink-0 cursor-pointer px-2 text-lg text-gray-500 transition-colors hover:text-red-400"
                      aria-label={`Remove option ${index + 1}`}
                      onClick={() => removeOptionAt(index)}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              {options.length < 6 && (
                <button
                  type="button"
                  className={`${secondaryButton} self-start`}
                  onClick={() => setOptions((prev) => [...prev, ''])}
                >
                  + Add option
                </button>
              )}
            </div>
            <input
              className={inputClass}
              placeholder="Question image path (optional) — e.g. questions/foo.png"
              value={questionImage}
              onChange={(event) => setQuestionImage(event.target.value)}
              maxLength={500}
            />
            <div className="flex gap-3">
              <label className="flex flex-1 flex-col gap-1 text-xs text-gray-400">
                Timer (seconds, 0 = untimed)
                <input
                  className={inputClass}
                  type="number"
                  min={0}
                  max={600}
                  value={timeOut}
                  onChange={(event) => setTimeOut(event.target.value)}
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-xs text-gray-400">
                Level
                <select
                  className={inputClass}
                  value={level}
                  onChange={(event) => setLevel(event.target.value)}
                >
                  {LEVELS.map((value) => (
                    <option key={value} value={value}>
                      Level {value}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              className={`${primaryButton} self-start`}
              disabled={busy}
              onClick={() => void submitQuestion()}
            >
              {busy ? 'Adding…' : 'Add question'}
            </button>
          </section>
        )}
      </main>
    </div>
  );
};
