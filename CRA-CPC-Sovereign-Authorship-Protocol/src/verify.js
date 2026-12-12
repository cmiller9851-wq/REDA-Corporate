import {
  CPC_FORMULA,
  EVENT_FIELDS,
  GENESIS_HASH,
  HEX64,
  LOG_VERSION,
  PHASE_RANK,
} from "./constants.js";
import { coinIdentity, hashSemanticAnchor } from "./cascade.js";
import { hashEvent } from "./log.js";
import { isPlainObjectValue } from "./canonical.js";

/**
 * Replay a cascade log from the genesis hash and evaluate the CPC invariant.
 *
 * CPC = { (O, T, E, A) | A = Credit(O) ∧ ¬Possess(E) }
 *
 * Solvency follows Solvency_Equation.md:
 *   D = 0 → full credit assigned
 *   D > 0 → breach detected
 *   S = C / (D + 1)
 *
 * C is 1 only when every cascade has explicit, durable, continuous Credit(O)
 * and the hash chain replays cleanly. Otherwise C is 0.
 * D counts authorship breaches plus integrity failures, so debt accumulates
 * once per finding and a broken chain cannot report S = 1.
 */

const ALLOWED_FIELDS = new Set(EVENT_FIELDS);

export function solvencyEquation({ C, D }) {
  if (!Number.isInteger(C) || C < 0) {
    throw new TypeError("C must be a non-negative integer");
  }
  if (!Number.isInteger(D) || D < 0) {
    throw new TypeError("D must be a non-negative integer");
  }
  return {
    C,
    D,
    S: C / (D + 1),
    fullCredit: D === 0 && C > 0,
    breach: D > 0,
  };
}

function breach(list, record) {
  list.push(record);
}

function isCredit(event, origin) {
  if (event.phase !== "A" || !isPlainObjectValue(event.body)) return false;
  if (typeof origin.originId !== "string" || origin.originId.length === 0) return false;
  if (typeof origin.anchorHash !== "string" || !HEX64.test(origin.anchorHash)) return false;
  const body = event.body;
  return (
    body.explicit === true &&
    body.durable === true &&
    body.creditTo === origin.originId &&
    body.anchorHash === origin.anchorHash &&
    body.provenanceTag === origin.provenanceTag &&
    body.coinId === origin.coinId &&
    typeof body.statement === "string" &&
    body.statement.trim().length > 0
  );
}

function checkChain(events, integrity) {
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (!isPlainObjectValue(event)) {
      breach(integrity, {
        code: "tamper",
        seq: index,
        reason: "event is not an object",
      });
      continue;
    }

    for (const key of Object.keys(event)) {
      if (!ALLOWED_FIELDS.has(key)) {
        breach(integrity, {
          code: "tamper",
          seq: Number.isInteger(event.seq) ? event.seq : index,
          reason: `unexpected field ${key} is outside the hash preimage`,
        });
      }
    }

    if (event.seq !== index) {
      breach(integrity, {
        code: "tamper",
        seq: Number.isInteger(event.seq) ? event.seq : index,
        reason: "sequence discontinuity",
      });
    }

    const expectedPrev = index === 0 ? GENESIS_HASH : events[index - 1]?.hash;
    if (event.prevHash !== expectedPrev) {
      breach(integrity, {
        code: "tamper",
        seq: Number.isInteger(event.seq) ? event.seq : index,
        reason: "prevHash discontinuity",
      });
    } else if (typeof event.prevHash !== "string" || !HEX64.test(event.prevHash)) {
      breach(integrity, {
        code: "tamper",
        seq: Number.isInteger(event.seq) ? event.seq : index,
        reason: "prevHash is not 64 lowercase hex characters",
      });
    }

    let recomputed = null;
    try {
      recomputed = hashEvent(event);
    } catch {
      recomputed = null;
    }
    if (recomputed === null || event.hash !== recomputed) {
      breach(integrity, {
        code: "tamper",
        seq: Number.isInteger(event.seq) ? event.seq : index,
        reason: "hash mismatch",
      });
    }
  }
}

function verifyGroup(cascadeId, events, breaches, expectations) {
  const phases = events.map((event) => event.phase);
  const originEvent = events.find((event) => event.phase === "O");

  if (!originEvent || !isPlainObjectValue(originEvent.body)) {
    breach(breaches, {
      code: "incomplete-cascade",
      cascadeId,
      seq: events[0]?.seq ?? null,
      reason: "missing Origin (O)",
    });
    return {
      cascadeId,
      originId: null,
      anchorHash: null,
      coinId: null,
      creditHolds: false,
      phases,
    };
  }

  const origin = originEvent.body;
  let sound = false;
  const originReady =
    typeof origin.originId === "string" &&
    origin.originId.length > 0 &&
    typeof origin.anchorHash === "string" &&
    HEX64.test(origin.anchorHash) &&
    typeof origin.provenanceTag === "string" &&
    origin.provenanceTag.length > 0 &&
    typeof origin.coinId === "string" &&
    HEX64.test(origin.coinId) &&
    typeof origin.semanticAnchor === "string" &&
    origin.semanticAnchor.length > 0 &&
    Array.isArray(origin.primaryAnchors);

  if (!originReady) {
    breach(breaches, {
      code: "incomplete-cascade",
      cascadeId,
      seq: originEvent.seq,
      phase: "O",
      reason: "Origin is missing identity, semantic anchor, provenance tag, or coin id",
    });
  } else {
    sound = true;
    let committed = null;
    try {
      committed = hashSemanticAnchor(origin.semanticAnchor, origin.primaryAnchors);
    } catch {
      committed = null;
    }
    if (committed !== origin.anchorHash) {
      sound = false;
      breach(breaches, {
        code: "anchor-mutation",
        cascadeId,
        seq: originEvent.seq,
        phase: "O",
        reason: "anchor hash does not commit to the semantic anchor",
      });
    }
    const coined = coinIdentity({
      originId: origin.originId,
      anchorHash: origin.anchorHash,
      provenanceTag: origin.provenanceTag,
    });
    if (coined !== origin.coinId) {
      sound = false;
      breach(breaches, {
        code: "anchor-mutation",
        cascadeId,
        seq: originEvent.seq,
        phase: "O",
        reason: "coin id does not commit to Origin, anchor, and provenance tag",
      });
    }
  }

  if (
    expectations.expectedOriginId !== undefined &&
    origin.originId !== expectations.expectedOriginId
  ) {
    breach(breaches, {
      code: "anchor-mutation",
      cascadeId,
      seq: originEvent.seq,
      phase: "O",
      reason: "Origin identity does not match the verifiable input",
    });
  }
  if (
    expectations.expectedAnchorHash !== undefined &&
    origin.anchorHash !== expectations.expectedAnchorHash
  ) {
    breach(breaches, {
      code: "anchor-mutation",
      cascadeId,
      seq: originEvent.seq,
      phase: "O",
      reason: "Origin anchor hash does not match the verifiable input",
    });
  }

  let lastRank = -1;
  for (const event of events) {
    const rank = PHASE_RANK[event.phase];
    if (rank === undefined) {
      breach(breaches, {
        code: "incomplete-cascade",
        cascadeId,
        seq: event.seq,
        phase: event.phase,
        reason: `unknown phase ${String(event.phase)}`,
      });
      continue;
    }
    if (rank < lastRank) {
      breach(breaches, {
        code: "incomplete-cascade",
        cascadeId,
        seq: event.seq,
        phase: event.phase,
        reason: "phase is out of lifecycle order O → T → E → A",
      });
    } else {
      lastRank = rank;
    }
  }

  const present = new Set(phases);
  if (!present.has("T")) {
    breach(breaches, {
      code: "incomplete-cascade",
      cascadeId,
      seq: null,
      reason: "missing Transmission (T)",
    });
  }
  if (!present.has("E")) {
    breach(breaches, {
      code: "incomplete-cascade",
      cascadeId,
      seq: null,
      reason: "missing Echo (E)",
    });
  }

  for (const event of events) {
    if (event.cascadeId !== origin.coinId) {
      breach(breaches, {
        code: "anchor-mutation",
        cascadeId,
        seq: event.seq,
        phase: event.phase,
        reason: "cascade id does not match the coined identity",
      });
    }
    const body = isPlainObjectValue(event.body) ? event.body : {};
    if (
      body.anchorHash !== origin.anchorHash ||
      body.provenanceTag !== origin.provenanceTag ||
      body.coinId !== origin.coinId
    ) {
      breach(breaches, {
        code: "anchor-mutation",
        cascadeId,
        seq: event.seq,
        phase: event.phase,
        expectedAnchorHash: origin.anchorHash ?? null,
        actualAnchorHash: body.anchorHash ?? null,
        reason: "anchor metadata is not intact across the transformation",
      });
    }
  }

  const echoes = events.filter((event) => event.phase === "E");
  for (const echo of echoes) {
    const possessed = echo.body?.possessed;
    if (possessed !== false) {
      breach(breaches, {
        code: "possession",
        cascadeId,
        seq: echo.seq,
        echoSystem: echo.body?.echoSystem ?? null,
        possessed: possessed === true,
        reason:
          possessed === true
            ? "Echo claims possession; CPC requires ¬Possess(E)"
            : "Echo does not record possessed: false, so ¬Possess(E) is not established",
      });
    }
  }

  const credits = events.filter((event) => isCredit(event, origin));
  const lastCreditSeq = credits.reduce((max, event) => Math.max(max, event.seq), -1);
  const echoAfterCredit = echoes.some((event) => event.seq > lastCreditSeq);
  const creditContinuous = credits.length > 0 && !echoAfterCredit && present.has("E");

  if (!creditContinuous) {
    breach(breaches, {
      code: "missing-credit",
      cascadeId,
      seq: echoes[0]?.seq ?? null,
      reason:
        credits.length === 0
          ? "A ≠ Credit(O): no explicit, durable acknowledgment credits Origin"
          : "credit is not continuous: an Echo is not closed by Credit(O)",
    });
  }

  return {
    cascadeId,
    originId: origin.originId ?? null,
    anchorHash: origin.anchorHash ?? null,
    coinId: origin.coinId ?? null,
    creditHolds: creditContinuous && sound,
    phases,
    creditCount: credits.length,
  };
}

/**
 * @param {{ version?: string, events: object[] }} log
 * @param {{ expectedOriginId?: string, expectedAnchorHash?: string }} [expectations]
 *        Optional inputs from outside the log. When set, Origin must match them.
 */
export function verifyCascade(log, expectations = {}) {
  if (!log || !Array.isArray(log.events)) {
    throw new TypeError("log.events must be an array");
  }
  if (!isPlainObjectValue(expectations)) {
    throw new TypeError("expectations must be a plain object");
  }

  const integrity = [];
  if (log.version !== LOG_VERSION) {
    breach(integrity, {
      code: "tamper",
      seq: null,
      reason: `log version must be ${LOG_VERSION}`,
    });
  }

  checkChain(log.events, integrity);

  const breaches = [];
  const groups = new Map();
  for (const event of log.events) {
    if (!isPlainObjectValue(event) || typeof event.cascadeId !== "string") continue;
    const list = groups.get(event.cascadeId);
    if (list) list.push(event);
    else groups.set(event.cascadeId, [event]);
  }

  if (log.events.length === 0) {
    breach(breaches, {
      code: "incomplete-cascade",
      cascadeId: null,
      seq: null,
      reason: "log contains no O → T → E → A cascade",
    });
  }

  const cascades = [];
  let creditHolds = log.events.length > 0;
  for (const [cascadeId, cascadeEvents] of groups) {
    const report = verifyGroup(cascadeId, cascadeEvents, breaches, expectations);
    if (!report.creditHolds) creditHolds = false;
    cascades.push(report);
  }
  if (groups.size === 0) creditHolds = false;
  if (integrity.length > 0) creditHolds = false;
  if (!creditHolds && breaches.length === 0 && integrity.length === 0) {
    breach(breaches, {
      code: "incomplete-cascade",
      cascadeId: null,
      seq: null,
      reason: "cascade does not establish explicit, durable, continuous Credit(O)",
    });
  }

  const equation = solvencyEquation({
    C: creditHolds ? 1 : 0,
    D: breaches.length + integrity.length,
  });
  const solvent = equation.fullCredit === true;

  return {
    valid: solvent,
    formula: CPC_FORMULA,
    integrity,
    breaches,
    cascades,
    solvency: {
      ...equation,
      solvent,
    },
  };
}
