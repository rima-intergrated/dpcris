import { api, getOrCreateDeviceId } from "./api";
import {
  consumeBlockSequence,
  deleteQueued,
  enqueue,
  getIdBlockStatus,
  listPending,
  recordFailure,
  saveIdBlock,
} from "../db/database";
import { createIdempotencyKey, generateTrackingIdFromSequence } from "../utils/backoff";

/**
 * Background sync engine (Layer 1 offline-first):
 * - Drains the SQLite outbox in one POST /parcels/sync batch.
 * - Server dedupes by idempotencyKey, so retries are always safe.
 * - Per-item failures get exponential backoff (next_retry_at in SQLite);
 *   network failures reschedule the whole batch the same way.
 */
const ID_BLOCK_SIZE = 100;
const ID_BLOCK_LOW_WATER = 10;

/**
 * Ensure this device holds a tracking-ID block with at least
 * `minimumRemaining` numbers left. Online: reserves a fresh block from the
 * server. Offline: silently keeps whatever block is already on the device.
 */
export async function ensureIdBlock(minimumRemaining = ID_BLOCK_LOW_WATER) {
  const status = await getIdBlockStatus().catch(() => null);
  if (status && status.remaining >= minimumRemaining) return status;
  try {
    const deviceId = await getOrCreateDeviceId();
    const allocation = await api.post("/parcels/id-blocks", { deviceId, size: ID_BLOCK_SIZE });
    await saveIdBlock(allocation);
    return getIdBlockStatus();
  } catch {
    return status; // offline (or server error): keep issuing from the existing block
  }
}

/**
 * Issue the next final tracking ID from the local reserved block.
 * Works fully offline once a block exists; returns null only when no block
 * has ever been reserved (first-ever sign-in with no connectivity).
 */
export async function issueNextTrackingId() {
  await ensureIdBlock().catch(() => {});
  const consumed = await consumeBlockSequence().catch(() => null);
  if (!consumed) return null;
  return {
    trackingId: generateTrackingIdFromSequence(consumed.operatorCode, consumed.year, consumed.sequenceNumber),
    allocationId: consumed.allocationId,
    deviceId: consumed.deviceId,
    remaining: consumed.remaining,
  };
}

export async function enqueueParcel(data) {
  const idempotencyKey = data.idempotencyKey || createIdempotencyKey();
  await enqueue({ type: "parcel.create", payload: data, idempotencyKey });
  return idempotencyKey;
}

export async function enqueueEvent(event) {
  const idempotencyKey = event.idempotencyKey || createIdempotencyKey();
  await enqueue({ type: "parcel.event", payload: event, idempotencyKey });
  return idempotencyKey;
}

export async function syncPending() {
  const pending = await listPending(50);
  if (!pending.length) return { synced: 0, failed: 0, skipped: true };

  const parcels = [];
  const events = [];
  for (const item of pending) {
    if (item.type === "parcel.create") {
      parcels.push({ idempotencyKey: item.idempotency_key, data: item.payload });
    } else if (item.type === "parcel.event") {
      events.push({ ...item.payload, idempotencyKey: item.idempotency_key });
    }
  }

  let results;
  try {
    const data = await api.post("/parcels/sync", { parcels, events });
    results = data.results || [];
  } catch (err) {
    // Network/server failure: back off every item, keep them queued.
    for (const item of pending) {
      await recordFailure(item.id, err.message);
    }
    return { synced: 0, failed: pending.length, networkError: err.message };
  }

  const byRef = new Map();
  for (const r of results) if (r.ref) byRef.set(r.ref, r);

  let synced = 0;
  let failed = 0;
  const createdTrackingIds = {};
  for (const item of pending) {
    const result = byRef.get(item.idempotency_key);
    if (result?.ok) {
      await deleteQueued(item.id);
      synced += 1;
      if (result.trackingId) createdTrackingIds[item.idempotency_key] = result.trackingId;
    } else {
      await recordFailure(item.id, result?.error || "Server rejected item");
      failed += 1;
    }
  }
  // Top up the offline ID block while we know we are online.
  await ensureIdBlock().catch(() => {});
  return { synced, failed, createdTrackingIds };
}
