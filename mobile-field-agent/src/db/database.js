import * as SQLite from "expo-sqlite";
import { computeBackoffMs, createIdempotencyKey } from "../utils/backoff";

/**
 * Offline-first outbox (Layer 1). Every capture/event is written to SQLite
 * FIRST with a client-generated idempotency key, then synced by the sync
 * engine. Retries can therefore never duplicate server records.
 */
let dbPromise = null;

async function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync("dpcris-field.db");
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS sync_queue (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          type TEXT NOT NULL,
          idempotency_key TEXT NOT NULL UNIQUE,
          payload_json TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          next_retry_at INTEGER,
          last_error TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sync_queue_retry ON sync_queue(next_retry_at, created_at);
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function initDb() {
  await getDb();
}

export async function enqueue({ type, payload, idempotencyKey }) {
  const db = await getDb();
  const key = idempotencyKey || createIdempotencyKey();
  await db.runAsync(
    "INSERT INTO sync_queue (type, idempotency_key, payload_json, attempts, next_retry_at, created_at) VALUES (?, ?, ?, 0, NULL, ?)",
    [type, key, JSON.stringify(payload), Date.now()]
  );
  return key;
}

export async function listPending(limit = 50) {
  const db = await getDb();
  const now = Date.now();
  const rows = await db.getAllAsync(
    "SELECT * FROM sync_queue WHERE next_retry_at IS NULL OR next_retry_at <= ? ORDER BY created_at ASC LIMIT ?",
    [now, limit]
  );
  return rows.map((row) => ({
    ...row,
    payload: JSON.parse(row.payload_json),
  }));
}

export async function countPending() {
  const db = await getDb();
  const row = await db.getFirstAsync("SELECT COUNT(*) AS n FROM sync_queue");
  return row?.n || 0;
}

export async function deleteQueued(id) {
  const db = await getDb();
  await db.runAsync("DELETE FROM sync_queue WHERE id = ?", [id]);
}

export async function recordFailure(id, errorMessage) {
  const db = await getDb();
  const row = await db.getFirstAsync("SELECT attempts FROM sync_queue WHERE id = ?", [id]);
  const attempts = (row?.attempts || 0) + 1;
  const nextRetryAt = Date.now() + computeBackoffMs(attempts);
  await db.runAsync(
    "UPDATE sync_queue SET attempts = ?, next_retry_at = ?, last_error = ? WHERE id = ?",
    [attempts, nextRetryAt, String(errorMessage || "Sync failed").slice(0, 300), id]
  );
  return { attempts, nextRetryAt };
}

export async function listAllQueued(limit = 100) {
  const db = await getDb();
  const rows = await db.getAllAsync(
    "SELECT * FROM sync_queue ORDER BY created_at DESC LIMIT ?",
    [limit]
  );
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload_json) }));
}

