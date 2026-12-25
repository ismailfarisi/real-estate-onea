import Link from 'next/link';
import { type Session, scopeOf } from './access';

export type SourceRow = {
  id: string; name: string; developer: string | null; projectId: string | null; areaId: string | null; project: string | null; projectSlug: string | null; area: string | null; provider: string; feedUrl: string | null; hasToken: boolean;
  everyHours: number; fullList: boolean; staleAfterDays: number; showOnSite: boolean; active: boolean; checkedAt: string | null; lastError: string | null; units: Record<string, number>; priceFrom: number | null; oldestCheck: string | null; waitingBatchId: string | null;
};
export const UNIT_WORDS: Record<string, { text: string; tone: string }> = { available: { text: 'For sale', tone: 'ok' }, reserved: { text: 'Reserved', tone: 'warn' }, sold: { text: 'Sold', tone: '' }, off_market: { text: 'Off the market', tone: '' } };
export const LIST_WORDS: Record<string, { text: string; tone: string }> = { waiting: { text: 'Waits for approval', tone: 'warn' }, applied: { text: 'Approved', tone: 'ok' }, rejected: { text: 'Turned down', tone: 'danger' }, replaced: { text: 'Replaced by a newer list', tone: '' }, expired: { text: 'Waited too long', tone: '' }, unchanged: { text: 'Nothing new', tone: '' } };

export function InventoryTabs({ on, session }: { on: 'sources' | 'units' | 'checks'; session: Session }) {
  return (
    <nav className="actions" aria-label="Inventory" style={{ marginBottom: 'var(--space-lg)' }}>
      <Link className={`btn small ${on === 'sources' ? 'primary' : ''}`} href="/inventory" aria-current={on === 'sources' ? 'page' : undefined}>Price lists</Link>
      <Link className={`btn small ${on === 'units' ? 'primary' : ''}`} href="/inventory/units" aria-current={on === 'units' ? 'page' : undefined}>Units</Link>
      {scopeOf(session) ? <Link className={`btn small ${on === 'checks' ? 'primary' : ''}`} href="/inventory/checks" aria-current={on === 'checks' ? 'page' : undefined}>Listing checks</Link> : null}
    </nav>
  );
}
