/**
 * Helpers for keyword search with LIKE / ILIKE.
 * A visitor's "%" or "_" is matched as that character, not as a wildcard.
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** "%term%" for a contains-match, with the visitor's own wildcards escaped. */
export function contains(text: string): string {
  return `%${escapeLike(text.trim())}%`;
}

/** Lower-cased words of a query, at most `max`, each a contains-pattern. Empty words are dropped. */
export function wordPatterns(text: string, max = 6): string[] {
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, max)
    .map((w) => `%${escapeLike(w)}%`);
}
