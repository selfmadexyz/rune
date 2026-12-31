import { env } from '@backend/env';
import { logger } from '@backend/lib/logger';
import { drizzle } from 'drizzle-orm/node-postgres';

export const db = drizzle({ connection: { connectionString: env.DATABASE_URL, allowExitOnIdle: true } });

db.$client.on('error', () => {
  logger.error('Lost idle PostgreSQL connection');
});
