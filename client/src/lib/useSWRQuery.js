import { useCallback, useEffect, useRef, useState } from 'react';
import api from './api.js';
import cacheStore from './cacheStore.js';

const inFlightRequests = new Map();

/**
 * Stale-While-Revalidate hook backed by cacheStore (Map + localStorage).
 * Hydrates synchronously in 0ms if cached data exists, deduplicates concurrent
 * identical GETs, and silently revalidates when cacheStore invalidates prefixes.
 */
export function useSWRQuery(
  key,
  fetcher,
  { enabled = true, revalidateOnMount = true, ttlMs, keepPreviousData = false } = {}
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
    if (cached !== undefined) {
      setData(cached);
    } else if (!keepPreviousData) {
      setData(undefined);
    }
  }, [key, enabled, keepPreviousData]);

  const revalidate = useCallback(
    async ({ force = true } = {}) => {
      if (!enabled || !key) return undefined;

      if (!force && inFlightRequests.has(key)) {
        setIsValidating(true);
        try {
          const shared = await inFlightRequests.get(key);
          setData(shared);
          return shared;
        } catch (err) {
          setError(err);
          return undefined;
        } finally {
          setIsValidating(false);
        }
      }

      setIsValidating(true);
      setError(null);

      const requestPromise = (async () => {
        const result = fetcherRef.current
          ? await fetcherRef.current()
          : (await api.get(key)).data?.data;
        cacheStore.set(key, result, ttlMs);
        return result;
      })();

      inFlightRequests.set(key, requestPromise);

      try {
        const result = await requestPromise;
        setData(result);
        return result;
      } catch (err) {
        setError(err);
        return undefined;
      } finally {
        if (inFlightRequests.get(key) === requestPromise) {
          inFlightRequests.delete(key);
        }
        setIsValidating(false);
      }
    },
    [key, enabled, ttlMs]
  );

  useEffect(() => {
    if (!enabled || !key) return undefined;

    const unsubKey = cacheStore.subscribe(key, (nextData) => {
      setData(nextData);
    });

    const unsubInvalidate = cacheStore.onInvalidate((prefix) => {
      if (key.startsWith(prefix)) {
        revalidate({ force: true });
      }
    });

    if (revalidateOnMount || cacheStore.getSync(key) === undefined) {
      revalidate({ force: false });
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

  const refetch = useCallback(() => revalidate({ force: true }), [revalidate]);

  return {
    data,
    error,
    isLoading: enabled && Boolean(key) && data === undefined && !error,
    isValidating,
    mutate,
    refetch,
  };
}

export default useSWRQuery;
