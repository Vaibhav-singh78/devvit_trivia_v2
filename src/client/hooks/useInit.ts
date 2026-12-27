import { useCallback, useEffect, useState } from 'react';
import type { InitResponse } from '../../shared/schema';
import { fetchInit } from '../lib/api';

export const useInit = () => {
  const [data, setData] = useState<InitResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const init = await fetchInit();
        if (!cancelled) {
          setData(init);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load');
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  return {
    data,
    error,
    loading: data === null && error === null,
    reload,
  };
};
