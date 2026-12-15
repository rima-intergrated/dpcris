import { api } from "./api";
import { deleteQueued, enqueue, listPending, recordFailure } from "../db/database";
import { createIdempotencyKey } from "../utils/backoff";

/**
 * Background sync engine (Layer 1 offline-first):
 * - Drains the SQLite outbox in one POST /parcels/sync batch.
 * - Server dedupes by idempotencyKey, so retries are always safe.
 * - Per-item failures get exponential backoff (next_retry_at in SQLite);
 *   network failures reschedule the whole batch the same way.
 */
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
  return { synced, failed, createdTrackingIds };
}
