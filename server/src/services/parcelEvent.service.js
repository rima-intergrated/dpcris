import { ParcelEvent } from "../models/ParcelEvent.js";

/**
 * Append an immutable parcel lifecycle event.
 * Enforces idempotency when idempotencyKey is provided.
 */
export async function appendParcelEvent({
  parcelId,
  operatorId,
  eventType,
  eventTime = new Date(),
  location = null,
  notes = null,
  source = "FIELD_APP",
  actorUserId = null,
  actorType = "USER",
  idempotencyKey = null,
  eventMetadata = null,
  session = null,
}) {
  if (idempotencyKey) {
    const existing = await ParcelEvent.findOne({ parcelId, idempotencyKey }).session(session);
    if (existing) return { event: existing, deduped: true };
  }

  const [event] = await ParcelEvent.create(
    [
      {
        parcelId,
        operatorId,
        eventType,
        eventTime,
        location,
        notes,
        source,
        actorUserId,
        actorType,
        idempotencyKey,
        eventMetadata,
      },
    ],
    { session }
  );

  return { event, deduped: false };
}
