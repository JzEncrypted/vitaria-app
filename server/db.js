import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

const { Pool } = pg;
const projectUrl = process.env.SUPABASE_URL || 'https://srbsrhfksbahaplsaqkt.supabase.co';
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase's pooler/database URL is preferred. The fallback is intentionally
  // absent: production must never silently fall back to a local SQLite file.
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: Number(process.env.DATABASE_POOL_MAX || 10),
});
const transactionStore = new AsyncLocalStorage();

function postgresSql(sql, params) {
  let index = 0;
  const text = sql.replace(/\?/g, () => `$${++index}`)
    .replace(/datetime\('now'(?:,'localtime')?\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/\bLIKE\b/gi, 'ILIKE');
  return { text, values: params };
}
function client() { return transactionStore.getStore() || pool; }

export async function query(sql, params = []) {
  const result = await client().query(postgresSql(sql, params));
  return { rows: result.rows, rowCount: result.rowCount || 0 };
}
function parameters(values) { return values.length === 1 && Array.isArray(values[0]) ? values[0] : values; }
export async function all(sql, ...params) { return (await query(sql, parameters(params))).rows; }
export async function get(sql, ...params) { return (await query(sql, parameters(params))).rows[0]; }
export async function run(sql, ...params) { return query(sql, parameters(params)); }
export async function transaction(callback) {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    const value = await transactionStore.run(connection, callback);
    await connection.query('COMMIT');
    return value;
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally { connection.release(); }
}
export function getDatabase() { return { query, all, get, run, transaction }; }
export async function audit(entry = {}) {
  const id = entry.id || `audit-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return run(
    `INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, details, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, entry.actor_id ?? entry.actorId ?? null, entry.action ?? 'unknown',
      entry.entity_type ?? entry.entityType ?? null, entry.entity_id ?? entry.entityId ?? null,
      typeof entry.details === 'string' ? entry.details : entry.details == null ? null : JSON.stringify(entry.details),
      entry.ip_address ?? entry.ipAddress ?? null],
  );
}
export const databaseUrl = projectUrl;
console.log(`[Apotek Vitaria DB] Supabase PostgreSQL configured: ${projectUrl}`);
