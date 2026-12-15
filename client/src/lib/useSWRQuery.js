import { useCallback, useEffect, useRef, useState } from 'react';
import api from './api.js';
import cacheStore from './cacheStore.js';

/**
 * Stale-While-Revalidate hook backed by cacheStore (Map + localStorage).
 * Hydrates synchronously in 0ms if cached data exists, and silently revalidates
 * in the background. Automatically re-fetches when cacheStore invalidates its prefix.
 */
export function useSWRQuery(
  key,
  fetcher,
  { enabled = true, revalidateOnMount = true, ttlMs } = {}
) {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [data, setData] = useState(() =>
    enabled && key ? cacheStore.getSync(key) : undefined
  );
  const [error, setError] = useState(null);
  const [isValidating, setIsValidating] = useState(false);

  // Sync synchronously whenever key changes
  useEffect(() => {
    if (!enabled || !key) {
      setData(undefined);
      return;
    }
    const cached = cacheStore.getSync(key);
    setData(cached);
  }, [key, enabled]);

  const revalidate = useCallback(async () => {
    if (!enabled || !key) return undefined;
    setIsValidating(true);
    setError(null);
    try {
      const result = fetcherRef.current
        ? await fetcherRef.current()
        : (await api.get(key)).data?.data;
      cacheStore.set(key, result, ttlMs);
      setData(result);
      return result;
    } catch (err) {
      setError(err);
      return undefined;
    } finally {
      setIsValidating(false);
    }
  }, [key, enabled, ttlMs]);

  useEffect(() => {
    if (!enabled || !key) return undefined;

    const unsubKey = cacheStore.subscribe(key, (nextData) => {
      setData(nextData);
    });

    const unsubInvalidate = cacheStore.onInvalidate((prefix) => {
      if (key.startsWith(prefix)) {
        revalidate();
      }
    });

    if (revalidateOnMount || cacheStore.getSync(key) === undefined) {
      revalidate();
    }

    return () => {
      unsubKey();
      unsubInvalidate();
    };
  }, [key, enabled, revalidateOnMount, revalidate]);

  const mutate = useCallback(
    (updaterOrData) => {
      if (!key) return undefined;
      return cacheStore.mutate(key, updaterOrData);
    },
    [key]
  );

  return {
    data,
    error,
    isLoading: enabled && data === undefined && isValidating,
    isValidating,
    mutate,
    refetch: revalidate,
  };
}

export default useSWRQuery;
