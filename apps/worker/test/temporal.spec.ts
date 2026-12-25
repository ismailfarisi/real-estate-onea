/**
 * Timed work through a real Temporal server. Needs one running, so it is skipped without
 * TEMPORAL_ADDRESS and TEST_DATABASE_URL:
 *   temporal server start-dev --headless
 *   TEMPORAL_ADDRESS=localhost:7233 TEST_DATABASE_URL=postgres://… pnpm --filter @re/worker test
 * Build the API and this package first.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { StepsService as Steps } from '@re/api/dist/modules/steps/steps.service.js';
import { NativeConnection, Worker } from '@temporalio/worker';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = process.env.TEST_DATABASE_URL;
const on = !!(process.env.TEMPORAL_ADDRESS && db);
if (on) Object.assign(process.env, { DATABASE_URL: db, JOBS_ENABLED: 'false', TEMPORAL_TASK_QUEUE: `test-${randomUUID()}` });

describe.skipIf(!on)('timed work on Temporal', () => {
  let app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>;
  let steps: Steps;
  let worker: Worker;
  let running: Promise<void>;
  let connection: NativeConnection;
  let tenantId: string;
  let tx: never;
  const ran: { id: string; at: number }[] = [];
  const add = async (entityId: string, key: string, inMs: number) => {
    await steps.add(tx, { tenantId, kind: 'test.step', entity: 'test', entityId, key, runAt: new Date(Date.now() + inMs) });
    await steps.wake('test', entityId);
  };
  const of = (id: string) => ran.filter((r) => r.id === id);

  beforeAll(async () => {
    const { seed } = await import('@re/api/dist/database/seed.js');
    await seed({ reset: true, quiet: true });
    const { AppModule } = await import('@re/api/dist/app.module.js');
    const { StepsService } = await import('@re/api/dist/modules/steps/steps.service.js');
    const { DB } = await import('@re/api/dist/database/database.module.js');
    const { tenants } = await import('@re/api/dist/database/schema.js');
    const { createActivities } = await import('../src/activities.js');
    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    steps = app.get(StepsService);
    const drizzle = app.get(DB) as unknown as { select: () => { from: (t: unknown) => Promise<{ id: string }[]> } };
    tx = drizzle as never;
    tenantId = (await drizzle.select().from(tenants))[0].id;
    steps.register('test.step', async (s) => { ran.push({ id: s.entityId, at: Date.now() }); return 'ok'; });
    connection = await NativeConnection.connect({ address: process.env.TEMPORAL_ADDRESS });
    worker = await Worker.create({ connection, taskQueue: process.env.TEMPORAL_TASK_QUEUE!, workflowBundle: { codePath: fileURLToPath(new URL('../dist/workflow-bundle.js', import.meta.url)) }, activities: createActivities(steps) });
    running = worker.run();
  }, 60_000);
  afterAll(async () => {
    worker?.shutdown();
    await running;
    await connection?.close();
    await app?.close();
  }, 30_000);

  it('runs each step at its time, once, with the minute job looking too', async () => {
    const id = randomUUID();
    const start = Date.now();
    await add(id, `${id}:a`, 1500);
    await add(id, `${id}:b`, 3000);
    const jobs = setInterval(() => void steps.runDue(), 100);
    await expect.poll(() => of(id).length, { timeout: 15_000 }).toBe(2);
    await new Promise((r) => setTimeout(r, 1500));
    clearInterval(jobs);
    expect(of(id).length).toBe(2);
    expect(of(id)[0].at - start).toBeGreaterThanOrEqual(1500);
    expect(of(id)[1].at - start).toBeGreaterThanOrEqual(3000);
  }, 30_000);

  it('follows a change: the old time is dropped and the new one runs', async () => {
    const id = randomUUID();
    await add(id, `${id}:old`, 60_000);
    await steps.cancel(tx, 'test', id);
    await add(id, `${id}:new`, 1000);
    await expect.poll(() => of(id).length, { timeout: 15_000 }).toBe(1);
  }, 30_000);

  it('leaves work to the minute job when Temporal can\'t be reached, a few minutes late', async () => {
    const { TemporalEngine } = await import('@re/api/dist/modules/steps/temporal.engine.js');
    const good = process.env.TEMPORAL_ADDRESS;
    process.env.TEMPORAL_ADDRESS = 'localhost:1';
    const engine = steps.engine;
    steps.engine = new TemporalEngine(steps);
    try {
      const id = randomUUID();
      await add(id, `${id}:x`, 200); // must not throw
      await new Promise((r) => setTimeout(r, 400));
      await steps.runDue();
      expect(of(id)).toEqual([]);
      await steps.runDue(new Date(Date.now() + 6 * 60_000));
      expect(of(id).length).toBe(1);
    } finally {
      process.env.TEMPORAL_ADDRESS = good;
      steps.engine = engine;
    }
  }, 30_000);
});
