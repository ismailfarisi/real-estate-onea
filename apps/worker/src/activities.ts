import type { StepsService } from '@re/api/dist/modules/steps/steps.service.js';

/** What workflows may do. Both go through the API's own StepsService, which claims a step before running it. */
export function createActivities(steps: StepsService) {
  return {
    async nextStep(entity: string, entityId: string): Promise<{ id: string; runAt: string } | null> {
      const next = await steps.next(entity, entityId);
      return next && { id: next.id, runAt: next.runAt.toISOString() };
    },
    async runStep(id: string) {
      return steps.run(id, 'temporal');
    },
  };
}
export type Activities = ReturnType<typeof createActivities>;
