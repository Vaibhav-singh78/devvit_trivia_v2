import './index.css';

import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Domain } from '../shared/schema';
import { useInit } from './hooks/useInit';
import type { QuizSource, QuizSummary } from './hooks/useQuiz';
import { AuthorScreen } from './screens/AuthorScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ModScreen } from './screens/ModScreen';
import { QuizScreen } from './screens/QuizScreen';
import { ResultsScreen } from './screens/ResultsScreen';
import { SetsScreen } from './screens/SetsScreen';

type QuizRoute = {
  name: 'quiz';
  source: QuizSource;
  label: string;
};

type Route =
  | { name: 'home' }
  | { name: 'sets'; domain: Domain }
  | { name: 'author' }
  | { name: 'mod' }
  | QuizRoute
  | { name: 'results'; summary: QuizSummary; retry: QuizRoute };

const LoadingScreen = () => (
  <div className="flex min-h-screen items-center justify-center bg-gray-900">
    <p className="animate-pulse text-gray-400">Loading…</p>
  </div>
);

const ErrorScreen = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-900 p-6 text-center">
    <p className="text-red-400">{message}</p>
    <button
      className="cursor-pointer rounded-full bg-[#d93900] px-5 py-2.5 text-white transition-colors hover:bg-[#c23300]"
      onClick={onRetry}
    >
      Retry
    </button>
  </div>
);

export const App = () => {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [stack, setStack] = useState<Route[]>([]);
  const [nonce, setNonce] = useState(0);
  const { data: init, error, loading, reload } = useInit();

  const navigate = (next: Route) => {
    setStack((prev) => [...prev, route]);
    setRoute(next);
  };

  const goBack = () => {
    const previous = stack[stack.length - 1];
    setStack((prev) => prev.slice(0, -1));
    setRoute(previous ?? { name: 'home' });
  };

  const goHome = () => {
    setStack([]);
    setRoute({ name: 'home' });
  };

  if (loading) return <LoadingScreen />;
  if (init === null) return <ErrorScreen message={error ?? 'Failed to load'} onRetry={reload} />;

  const isGuest = init.username === 'guest';

  if (route.name === 'home') {
    return (
      <HomeScreen
        init={init}
        isGuest={isGuest}
        onOpenDomain={(domain) => navigate({ name: 'sets', domain })}
        onPlayDaily={() =>
          navigate({ name: 'quiz', source: { kind: 'daily' }, label: 'Daily Mix' })
        }
        onContribute={() => navigate({ name: 'author' })}
        onModerate={() => navigate({ name: 'mod' })}
      />
    );
  }

  if (route.name === 'mod') {
    return <ModScreen onBack={goBack} />;
  }

  if (route.name === 'author') {
    return (
      <AuthorScreen
        init={init}
        onBack={goBack}
        onPlaySet={(setId, label) =>
          navigate({ name: 'quiz', source: { kind: 'set', setId }, label })
        }
      />
    );
  }

  if (route.name === 'sets') {
    return (
      <SetsScreen
        domain={route.domain}
        isGuest={isGuest}
        onBack={goBack}
        onOpenDomain={(child) => navigate({ name: 'sets', domain: child })}
        onPlay={(set) => {
          if (isGuest) return;
          navigate({
            name: 'quiz',
            source: { kind: 'set', setId: set.set_id },
            label: set.title,
          });
        }}
      />
    );
  }

  if (route.name === 'quiz') {
    const quizRoute = route;
    const sourceKey =
      quizRoute.source.kind === 'set' ? `set-${quizRoute.source.setId}` : 'daily';
    return (
      <QuizScreen
        key={`${sourceKey}-${nonce}`}
        source={quizRoute.source}
        label={quizRoute.label}
        onExit={() => {
          reload();
          goHome();
        }}
        onFinish={(summary) => setRoute({ name: 'results', summary, retry: quizRoute })}
      />
    );
  }

  return (
    <ResultsScreen
      summary={route.summary}
      onHome={() => {
        reload();
        goHome();
      }}
      onRetry={() => {
        setNonce((prev) => prev + 1);
        setRoute(route.retry);
      }}
    />
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
