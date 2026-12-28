import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

// The browser's storage event does not fire in the window that wrote the value, so writers notify here.
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** A boolean UI preference persisted in localStorage. False during the static prerender. */
export function useStoredFlag(key: string): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) === 'true',
    () => false,
  );

  const setValue = useCallback((next: boolean) => {
    localStorage.setItem(key, String(next));
    listeners.forEach((listener) => listener());
  }, [key]);

  return [value, setValue];
}
