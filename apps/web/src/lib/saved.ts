/** Saved homes live in the visitor's browser (no account needed). */
import { cleanSaved, toggleSlug } from '@re/shared';

export { SAVED_MAX } from '@re/shared';
export const SAVED_KEY = 'onea.saved';
export const SAVED_EVENT = 'saved-change';

export function readSaved(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    return cleanSaved(JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? '[]'));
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
