import type { getSession } from '@/lib/session';

export type Session = Awaited<ReturnType<typeof getSession>>;
/** How many listings this person may change: all of them makes them part of the listings team. */
export const scopeOf = (s: Session) => s.grants['listings.update'];
