import { useSyncExternalStore } from 'react';

// These values do not announce changes, so there is nothing to subscribe to.
const subscribe = () => () => {};

/**
 * Read a browser-only value. The static prerender and hydration use serverValue,
 * then React re-reads in the browser. read must return a primitive or a stable reference.
 */
export function useClientValue<T>(read: () => T, serverValue: T): T {
  return useSyncExternalStore(subscribe, read, () => serverValue);
}
