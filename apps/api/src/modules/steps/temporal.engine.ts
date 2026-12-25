import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { Client, Connection } from '@temporalio/client';
import { alerts } from '../../common/alerts.js';
import { config } from '../../config.js';
import { StepsService, type StepEngine } from './steps.service.js';

const CONNECT_MS = 3000;

/**
 * Tells Temporal that something's timetable changed. It never holds up or fails the change itself: the
 * step is already in the database, and the minute job runs whatever Temporal hasn't within five minutes.
 */
@Injectable()
export class TemporalEngine implements StepEngine, OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Temporal');
  private connection: Connection | null = null;
  private client: Promise<Client> | null = null;

  constructor(private readonly steps: StepsService) {}

  onModuleInit() {
    if (config.temporal) this.steps.engine = this;
  }

  private connect(): Promise<Client> {
    const t = config.temporal!;
    this.client ??= (async () => {
      // Loaded only when Temporal is set up, so servers without it don't carry it in memory.
      const { Client, Connection } = await import('@temporalio/client');
      this.connection = await Connection.connect({ address: t.address, connectTimeout: CONNECT_MS });
      return new Client({ connection: this.connection, namespace: t.namespace });
    })().catch((e: unknown) => {
      this.client = null; // try again next time
      throw e;
    });
    return this.client;
  }

  async wake(entity: string, entityId: string) {
    try {
      const client = await this.connect();
      await client.connection.withDeadline(Date.now() + CONNECT_MS, () =>
        client.workflow.signalWithStart('timetable', { taskQueue: config.temporal!.taskQueue, workflowId: `${entity}:${entityId}`, args: [entity, entityId], signal: 'changed', signalArgs: [] }));
    } catch (e) {
      this.log.warn(`Could not reach Temporal (${(e as Error).message}); the minute job will do this work`);
      void alerts().notify('temporal', `Temporal can't be reached: ${(e as Error).message}. Reminders and follow-ups are up to five minutes late until it is back.`);
    }
  }

  async onApplicationShutdown() {
    await this.connection?.close().catch(() => undefined);
  }
}
