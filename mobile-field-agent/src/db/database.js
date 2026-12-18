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
        CREATE TABLE IF NOT EXISTS id_blocks (
          allocation_id TEXT PRIMARY KEY,
          operator_code TEXT NOT NULL,
          year INTEGER NOT NULL,
          device_id TEXT NOT NULL,
          start_sequence INTEGER NOT NULL,
          end_sequence INTEGER NOT NULL,
          next_sequence INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS field_config (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          config_json TEXT NOT NULL,
          dirty INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        );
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

/** Persist a server-reserved offline ID block (or refresh its cursor). */
export async function saveIdBlock(allocation) {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO id_blocks (allocation_id, operator_code, year, device_id, start_sequence, end_sequence, next_sequence, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(allocation_id) DO UPDATE SET operator_code = excluded.operator_code, year = excluded.year,
       device_id = excluded.device_id, end_sequence = excluded.end_sequence`,
    [
      allocation.allocationId,
      allocation.operatorCode,
      allocation.year,
      allocation.deviceId,
      allocation.startSequence,
      allocation.endSequence,
      allocation.startSequence,
      Date.now(),
    ]
  );
}

export async function getIdBlockStatus() {
  const db = await getDb();
  const row = await db.getFirstAsync(
    "SELECT * FROM id_blocks WHERE next_sequence <= end_sequence ORDER BY created_at DESC LIMIT 1"
  );
  if (!row) return null;
  return { ...row, remaining: row.end_sequence - row.next_sequence + 1 };
}

/**
 * Atomically consume the next sequence number from the active block.
 * Optimistic update (guarded on the read value) so rapid captures cannot
 * issue the same number twice.
 */
export async function consumeBlockSequence() {
  const db = await getDb();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const row = await db.getFirstAsync(
      "SELECT * FROM id_blocks WHERE next_sequence <= end_sequence ORDER BY created_at DESC LIMIT 1"
    );
    if (!row) return null;
    const result = await db.runAsync(
      "UPDATE id_blocks SET next_sequence = ? WHERE allocation_id = ? AND next_sequence = ?",
      [row.next_sequence + 1, row.allocation_id, row.next_sequence]
    );
    if (result.changes === 1) {
      return {
        allocationId: row.allocation_id,
        operatorCode: row.operator_code,
        year: row.year,
        deviceId: row.device_id,
        sequenceNumber: row.next_sequence,
        remaining: row.end_sequence - row.next_sequence,
      };
    }
  }
  return null;
}

/** Drop local blocks (called on sign-out; unused numbers simply remain gaps). */
export async function clearIdBlocks() {
  const db = await getDb();
  await db.runAsync("DELETE FROM id_blocks");
}

/** Cached field-capture options (branches/service types/weight bands) + unsynced-edit flag. */
export async function getCachedFieldConfig() {
  const db = await getDb();
  const row = await db.getFirstAsync("SELECT * FROM field_config WHERE id = 1");
  if (!row) return null;
  try {
    return { config: JSON.parse(row.config_json), dirty: Boolean(row.dirty), updatedAt: row.updated_at };
  } catch {
    return null;
  }
}

export async function saveCachedFieldConfig(config, { dirty = false } = {}) {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO field_config (id, config_json, dirty, updated_at) VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET config_json = excluded.config_json, dirty = excluded.dirty, updated_at = excluded.updated_at`,
    [JSON.stringify(config), dirty ? 1 : 0, Date.now()]
  );
}

export async function clearFieldConfigCache() {
  const db = await getDb();
  await db.runAsync("DELETE FROM field_config");
}

export async function listAllQueued(limit = 100) {
  const db = await getDb();
  const rows = await db.getAllAsync(
    "SELECT * FROM sync_queue ORDER BY created_at DESC LIMIT ?",
    [limit]
  );
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload_json) }));
}

