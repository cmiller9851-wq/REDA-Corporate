import { GENESIS_HASH, HEX64, LOG_VERSION, PHASES } from "./constants.js";
import { canonicalStringify, isPlainObjectValue, sha256 } from "./canonical.js";

/**
 * Append-only hash chain.
 *
 * Each event commits to its sequence, phase, cascade id, previous hash, and body.
 * The stored hash is not part of the preimage. Rewriting a body, a link, or a
 * hash changes the verifier result; repeating an event that is already linked
 * does not extend the log.
 */

const PHASE_SET = new Set(PHASES);

/** Fields covered by the event hash. `hash` itself is excluded. */
export function eventPreimage(event) {
  return {
    seq: event.seq,
    phase: event.phase,
    cascadeId: event.cascadeId,
    prevHash: event.prevHash,
    body: event.body,
  };
}

export function hashEvent(event) {
  return sha256(canonicalStringify(eventPreimage(event)));
}

export function createLog() {
  return {
    version: LOG_VERSION,
    events: [],
  };
}

function assertLinkInputs({ phase, cascadeId, body }) {
  if (!PHASE_SET.has(phase)) {
    throw new TypeError(`phase must be one of ${PHASES.join(", ")}`);
  }
  if (typeof cascadeId !== "string" || cascadeId.length === 0) {
    throw new TypeError("cascadeId must be a non-empty string");
  }
  if (!isPlainObjectValue(body)) {
    throw new TypeError("body must be a plain object");
  }
}

/**
 * Append one new link. Returns a new log; the previous log is left unchanged.
 * @returns {{ log: { version: string, events: object[] }, event: object, idempotent: boolean }}
 */
export function appendEvent(log, input) {
  if (!log || !Array.isArray(log.events)) {
    throw new TypeError("log.events must be an array");
  }
  assertLinkInputs(input);

  const seq = log.events.length;
  const prevHash = seq === 0 ? GENESIS_HASH : log.events[seq - 1].hash;
  const body = structuredClone(input.body);
  const draft = {
    seq,
    phase: input.phase,
    cascadeId: input.cascadeId,
    prevHash,
    body,
  };
  const hash = hashEvent(draft);
  const existing = log.events.find((event) => event.hash === hash);
  if (existing) {
    return { log, event: existing, idempotent: true };
  }

  const event = { ...draft, hash };
  return {
    log: {
      version: log.version ?? LOG_VERSION,
      events: [...log.events, event],
    },
    event,
    idempotent: false,
  };
}

/**
 * Ingest events that were already hashed.
 * An event whose hash is already in the log is a duplicate and is skipped.
 * Anything else must be the next contiguous link, or the replay is rejected.
 */
export function replayEvents(log, events) {
  if (!log || !Array.isArray(log.events)) {
    throw new TypeError("log.events must be an array");
  }
  if (!Array.isArray(events)) {
    throw new TypeError("events must be an array");
  }

  let current = {
    version: log.version ?? LOG_VERSION,
    events: log.events.map((event) => structuredClone(event)),
  };
  let applied = 0;
  let duplicates = 0;

  for (const incoming of events) {
    if (!incoming || typeof incoming.hash !== "string" || !HEX64.test(incoming.hash)) {
      throw new TypeError("replay event is missing a SHA-256 hash");
    }
    if (current.events.some((event) => event.hash === incoming.hash)) {
      duplicates += 1;
      continue;
    }

    const seq = current.events.length;
    const prevHash = seq === 0 ? GENESIS_HASH : current.events[seq - 1].hash;
    assertLinkInputs({
      phase: incoming.phase,
      cascadeId: incoming.cascadeId,
      body: incoming.body,
    });
    const body = structuredClone(incoming.body);
    const expectedHash = hashEvent({
      seq,
      phase: incoming.phase,
      cascadeId: incoming.cascadeId,
      prevHash,
      body,
    });
    if (
      incoming.seq !== seq ||
      incoming.prevHash !== prevHash ||
      incoming.hash !== expectedHash
    ) {
      throw new Error(
        `replay rejected at seq ${incoming.seq}: event is not the next link (expected seq ${seq})`,
      );
    }

    current = {
      version: current.version,
      events: [
        ...current.events,
        {
          seq,
          phase: incoming.phase,
          cascadeId: incoming.cascadeId,
          prevHash,
          body,
          hash: expectedHash,
        },
      ],
    };
    applied += 1;
  }

  return { log: current, applied, duplicates };
}
