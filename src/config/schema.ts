import { Client } from 'pg';
import { config } from './index';

// DB_SCHEMA berilgan bo'lsa, Postgres'da shu sxema bor ekanini ta'minlaydi.
// (Bir bazada bir nechta loyiha bo'lsa, har biri o'z sxemasida turadi.)
export async function ensureSchema(): Promise<void> {
  const { url, schema } = config.db;
  if (!url || !schema) return;
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  } finally {
    await client.end();
  }
}
