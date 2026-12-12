import {
  EVENT_TYPES,
  SOLID_ACTION,
  SOLID_SCHEMA_VERSION,
} from "./constants.js";
import { canonicalStringify, sha256 } from "./canonical.js";

/**
 * Project a cascade event into a Convergent Solid AO message envelope.
 * The same event bytes always produce the same IdempotencyKey, so a process
 * can apply the envelope once and ignore a later copy.
 *
 * Data is the canonical JSON of the event, including its hash, so the AO
 * process can replay the CPC link without reformatting it.
 */

export function toSolidEnvelope(event) {
  if (!event || typeof event.phase !== "string") {
    throw new TypeError("event.phase is required");
  }
  const data = {
    seq: event.seq,
    phase: event.phase,
    cascadeId: event.cascadeId,
    prevHash: event.prevHash,
    body: event.body,
    hash: event.hash,
  };
  const Data = canonicalStringify(data);
  return {
    Action: SOLID_ACTION,
    EventType: EVENT_TYPES[event.phase] ?? `CPC.${event.phase}`,
    SchemaVersion: SOLID_SCHEMA_VERSION,
    IdempotencyKey: sha256(Data),
    Data,
  };
}

export function exportCascade(log) {
  if (!log || !Array.isArray(log.events)) {
    throw new TypeError("log.events must be an array");
  }
  return log.events.map((event) => toSolidEnvelope(event));
}

/**
 * Apply envelopes in order. A repeated IdempotencyKey with the same Data is a
 * no-op. The same key with different Data is a conflict and is rejected.
 */
export function replayEnvelopes(envelopes) {
  if (!Array.isArray(envelopes)) {
    throw new TypeError("envelopes must be an array");
  }
  const seen = new Map();
  const applied = [];
  let duplicates = 0;

  for (const envelope of envelopes) {
    if (!envelope || typeof envelope.IdempotencyKey !== "string") {
      throw new TypeError("envelope is missing IdempotencyKey");
    }
    if (envelope.Action !== SOLID_ACTION) {
      throw new TypeError(`envelope Action must be ${SOLID_ACTION}`);
    }
    if (envelope.SchemaVersion !== SOLID_SCHEMA_VERSION) {
      throw new TypeError(`envelope SchemaVersion must be ${SOLID_SCHEMA_VERSION}`);
    }
    const prior = seen.get(envelope.IdempotencyKey);
    if (prior !== undefined) {
      if (prior !== envelope.Data) {
        throw new Error(
          `idempotency conflict for key ${envelope.IdempotencyKey}`,
        );
      }
      duplicates += 1;
      continue;
    }
    seen.set(envelope.IdempotencyKey, envelope.Data);
    applied.push(envelope);
  }

  return { applied, duplicates };
}
