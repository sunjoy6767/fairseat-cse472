import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

/** GET a path and track { data, error, loading }. Call reload() to refetch. */
export function useApi(path, { intervalMs } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const controller = useRef(null);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      controller.current?.abort();
      const ac = new AbortController();
      controller.current = ac;
      if (!silent) setState((s) => ({ ...s, loading: true }));
      try {
        const { data } = await api(path, { signal: ac.signal });
        setState({ data, error: null, loading: false });
      } catch (err) {
        if (err.name !== 'AbortError') setState((s) => ({ ...s, error: err, loading: false }));
      }
    },
    [path],
  );

  useEffect(() => {
    load();
    return () => controller.current?.abort();
  }, [load]);

  useEffect(() => {
    if (!intervalMs) return undefined;
    const id = setInterval(() => load({ silent: true }), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, load]);

  return { ...state, reload: load };
}
