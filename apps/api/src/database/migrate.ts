import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createPool } from './database.module.js';

const here = dirname(fileURLToPath(import.meta.url));

export async function runMigrations(url?: string) {
  const pool = createPool(url);
  try {
    await migrate(drizzle(pool), { migrationsFolder: join(here, '../../drizzle') });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => console.log('Migrations applied'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
