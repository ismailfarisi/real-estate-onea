/** Saved homes live in the visitor's browser (no account needed). */
import { cleanSaved, toggleSlug } from '@re/shared';

export { SAVED_MAX } from '@re/shared';
export const SAVED_KEY = 'homes.saved';
/** Earlier versions of the site kept the list under a key named after the brokerage. */
const OLD_KEY = /^[a-z0-9-]+\.saved$/;
export const SAVED_EVENT = 'saved-change';

export function readSaved(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const store = window.localStorage;
    if (store.getItem(SAVED_KEY) === null) {
      const old = Object.keys(store).find((k) => k !== SAVED_KEY && OLD_KEY.test(k));
      if (old) {
        store.setItem(SAVED_KEY, store.getItem(old)!);
        store.removeItem(old);
      }
    }
    return cleanSaved(JSON.parse(store.getItem(SAVED_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

export function writeSaved(slugs: string[]) {
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(cleanSaved(slugs)));
  } catch {
    /* private mode or storage full: nothing to do */
  }
  window.dispatchEvent(new Event(SAVED_EVENT));
}

/** Adds or removes a home; the newest saved comes first. Returns whether it is now saved. */
export function toggleSaved(slug: string) {
  const next = toggleSlug(readSaved(), slug);
  writeSaved(next.list);
  return next.saved;
}
