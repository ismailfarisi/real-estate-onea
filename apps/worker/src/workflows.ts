import { condition, continueAsNew, defineSignal, proxyActivities, setHandler, sleep } from '@temporalio/workflow';
import type { Activities } from './activities.js';

/** Sent whenever something's timetable changed: a viewing moved, a visitor replied, an import was decided. */
export const changed = defineSignal('changed');

const { nextStep, runStep } = proxyActivities<Activities>({ startToCloseTimeout: '2 minutes', retry: { initialInterval: '5 seconds', backoffCoefficient: 2, maximumInterval: '5 minutes' } });

/** Steps after which the workflow starts over with an empty history. */
const FRESH_START = 200;

/**
 * One of these per thing with work still to come (a viewing, a chat, an import, an investor's
 * alerts). It asks the database what is next, waits for that moment or for a change, runs it, and ends
 * when nothing is left. The database stays the record of what is due and what ran, so a workflow that
 * is lost or started twice can't send anything twice.
 */
export async function timetable(entity: string, entityId: string): Promise<void> {
  let dirty = false;
  setHandler(changed, () => { dirty = true; });
  for (let i = 0; i < FRESH_START; i++) {
    dirty = false;
    const next = await nextStep(entity, entityId);
    if (!next) {
      if (dirty) continue;
      return;
    }
    const wait = Date.parse(next.runAt) - Date.now();
    if (wait > 0 && (await condition(() => dirty, wait))) continue;
    const result = await runStep(next.id);
    // Another worker has it, or the clocks differ by a moment: look again shortly.
    if (result === 'not_mine') await sleep('5 seconds');
  }
  await continueAsNew<typeof timetable>(entity, entityId);
}
