import { Global, Inject, Injectable, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { alerts } from '../common/alerts.js';
import { config } from '../config.js';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;
/** A Drizzle handle that may be either the pool or an open transaction. */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

export const DB = Symbol('DB');
export const PG_POOL = Symbol('PG_POOL');
export const InjectDb = () => Inject(DB);

export function createPool(url = config.databaseUrl) {
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    // Give up on a database that doesn't answer instead of letting requests pile up.
    connectionTimeoutMillis: Number(process.env.DB_CONNECT_TIMEOUT_MS ?? 5000),
  });
  // An idle connection dropped by the server (a database restart, failover or maintenance) arrives here.
  // Without a listener Node treats it as unhandled and the whole API stops; with one, the pool simply
  // opens a new connection on the next query.
  pool.on('error', (err) => {
    log.error(`Database connection lost: ${err.message}`);
    void alerts().notify('database:connection', `Lost a database connection (${err.message}). The API keeps running and reconnects.`);
  });
  return pool;
}

const log = new Logger('Database');

@Injectable()
class PoolCloser implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}
  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    { provide: PG_POOL, useFactory: () => createPool() },
    { provide: DB, inject: [PG_POOL], useFactory: (pool: pg.Pool) => drizzle(pool, { schema }) },
    PoolCloser,
  ],
  exports: [DB, PG_POOL],
})
export class DatabaseModule {}
