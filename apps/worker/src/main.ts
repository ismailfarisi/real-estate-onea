import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NativeConnection, Worker } from '@temporalio/worker';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

// The API's own timers stay with the API; this process only runs what Temporal hands it.
process.env.JOBS_ENABLED = 'false';
const { AppModule } = await import('@re/api/dist/app.module.js');
const { config } = await import('@re/api/dist/config.js');
const { StepsService } = await import('@re/api/dist/modules/steps/steps.service.js');
const { createActivities } = await import('./activities.js');

const t = config.temporal;
if (!t) {
  console.error('Set TEMPORAL_ADDRESS (for example temporal:7233) to run the Temporal worker.');
  process.exit(1);
}
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
const connection = await NativeConnection.connect({ address: t.address });
const steps = app.get(StepsService);
const worker = await Worker.create({
  connection, namespace: t.namespace, taskQueue: t.taskQueue,
  workflowBundle: { codePath: fileURLToPath(new URL('./workflow-bundle.js', import.meta.url)) },
  activities: createActivities(steps),
  // Small on purpose: the work is a few database writes at a time, on a small server.
  maxConcurrentActivityTaskExecutions: 4, maxConcurrentWorkflowTaskExecutions: 4, maxCachedWorkflows: 50,
});

// Anything written while Temporal was away gets its workflow now.
for (const p of await steps.pending()) await steps.wake(p.entity, p.entityId);

// For the container's health check, on this machine only.
const ready = createServer((_q, res) => res.writeHead(worker.getState() === 'RUNNING' ? 200 : 503).end()).listen(Number(process.env.WORKER_HEALTH_PORT ?? 9465), '127.0.0.1');
console.log(`Temporal worker ready on ${t.address}, queue ${t.taskQueue}`);
try {
  await worker.run();
} finally {
  ready.close();
  await app.close();
  await connection.close();
}
