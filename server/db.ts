import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

let poolInstance: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!poolInstance) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error('DATABASE_URL is not set');
    }
    poolInstance = new Pool({
      connectionString: url,
      max: 1,               // important for serverless
      idleTimeoutMillis: 10_000,
    });
    poolInstance.on('error', (err) => {
      console.error('Unexpected PG pool error', err);
    });
  }
  return poolInstance;
}