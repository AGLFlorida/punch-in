import { useCallback, useEffect, useState } from 'react';

/**
 * Load data on mount and whenever fetcher changes. Wrap fetcher in useCallback,
 * or define it outside the component, so it only changes when its inputs do.
 */
export function useIpcData<T>(fetcher: () => Promise<T>, initialValue: T) {
  const [data, setData] = useState<T>(initialValue);

  const reload = useCallback(() => fetcher().then(setData).catch(console.error), [fetcher]);

  useEffect(() => {
    // Ignore a response that arrives after the inputs changed or the page closed
    let current = true;
    fetcher()
      .then((next) => { if (current) setData(next); })
      .catch(console.error);
    return () => { current = false; };
  }, [fetcher]);

  return { data, reload };
}
