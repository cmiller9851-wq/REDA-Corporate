import {
  DEFAULT_ORIGIN_ID,
  DEFAULT_PROVENANCE_TAG,
  DEFAULT_SEMANTIC_ANCHOR,
  PRIMARY_ANCHORS,
} from "./constants.js";
import { canonicalStringify, sha256 } from "./canonical.js";
import { appendEvent, createLog } from "./log.js";

/**
 * Cognitive Coin mint and the four cascade writers.
 * O mints identity. T, E, and A carry that identity forward unchanged.
 * The writers record what happened. They do not decide whether it was allowed;
 * verifyCascade does that.
 */

export function anchorMaterial(semanticAnchor, primaryAnchors = PRIMARY_ANCHORS) {
  if (typeof semanticAnchor !== "string" || semanticAnchor.length === 0) {
    throw new TypeError("semanticAnchor must be a non-empty string");
  }
  if (
    !Array.isArray(primaryAnchors) ||
    primaryAnchors.length === 0 ||
    primaryAnchors.some((item) => typeof item !== "string" || item.length === 0)
  ) {
    throw new TypeError("primaryAnchors must be a non-empty array of strings");
  }
  return {
    semanticAnchor,
    primaryAnchors: [...primaryAnchors],
  };
}

export function hashSemanticAnchor(semanticAnchor, primaryAnchors = PRIMARY_ANCHORS) {
  return sha256(canonicalStringify(anchorMaterial(semanticAnchor, primaryAnchors)));
}

export function coinIdentity({ originId, anchorHash, provenanceTag }) {
  return sha256(
    canonicalStringify({
      originId,
      anchorHash,
      provenanceTag,
    }),
  );
}

/**
 * Mint a Cognitive Coin. The same inputs always yield the same coin id,
 * cascade id, and anchor hash.
 */
export function mintCoin({
  originId = DEFAULT_ORIGIN_ID,
  semanticAnchor = DEFAULT_SEMANTIC_ANCHOR,
  primaryAnchors = PRIMARY_ANCHORS,
  provenanceTag = DEFAULT_PROVENANCE_TAG,
} = {}) {
  if (typeof originId !== "string" || originId.length === 0) {
    throw new TypeError("originId must be a non-empty string");
  }
  if (typeof provenanceTag !== "string" || provenanceTag.length === 0) {
    throw new TypeError("provenanceTag must be a non-empty string");
  }

  const anchors = [...primaryAnchors];
  const anchorHash = hashSemanticAnchor(semanticAnchor, anchors);
  const coinId = coinIdentity({ originId, anchorHash, provenanceTag });
  const body = {
    originId,
    coinId,
    semanticAnchor,
    primaryAnchors: anchors,
    anchorHash,
    provenanceTag,
  };

  return {
    originId,
    coinId,
    cascadeId: coinId,
    semanticAnchor,
    primaryAnchors: anchors,
    anchorHash,
    provenanceTag,
    body,
  };
}

export function appendOrigin(log, coin = mintCoin()) {
  return appendEvent(log, {
    phase: "O",
    cascadeId: coin.cascadeId,
    body: coin.body,
  });
}

export function appendTransmission(log, {
  cascadeId,
  boundary,
  anchorHash,
  provenanceTag,
  coinId,
}) {
  if (typeof boundary !== "string" || boundary.length === 0) {
    throw new TypeError("boundary must be a non-empty string");
  }
  return appendEvent(log, {
    phase: "T",
    cascadeId,
    body: {
      boundary,
      anchorHash,
      provenanceTag,
      coinId,
    },
  });
}

/**
 * Record an observation. `possessed` is required and is not coerced:
 * `false` is observation, `true` is a possession claim the verifier will reject.
 * `creditRef` is optional evidence; the formal credit is still the A event.
 */
export function appendEcho(log, {
  cascadeId,
  echoSystem,
  possessed,
  creditRef = null,
  anchorHash,
  provenanceTag,
  coinId,
}) {
  if (typeof echoSystem !== "string" || echoSystem.length === 0) {
    throw new TypeError("echoSystem must be a non-empty string");
  }
  if (typeof possessed !== "boolean") {
    throw new TypeError("possessed must be a boolean");
  }
  if (creditRef !== null && (typeof creditRef !== "string" || creditRef.length === 0)) {
    throw new TypeError("creditRef must be a non-empty string or null");
  }
  return appendEvent(log, {
    phase: "E",
    cascadeId,
    body: {
      echoSystem,
      possessed,
      creditRef,
      anchorHash,
      provenanceTag,
      coinId,
    },
  });
}

export function appendAcknowledgment(log, {
  cascadeId,
  creditTo,
  durable,
  explicit,
  anchorHash,
  provenanceTag,
  coinId,
  statement,
}) {
  if (typeof creditTo !== "string" || creditTo.length === 0) {
    throw new TypeError("creditTo must be a non-empty string");
  }
  if (typeof durable !== "boolean" || typeof explicit !== "boolean") {
    throw new TypeError("durable and explicit must be booleans");
  }
  if (typeof statement !== "string" || statement.trim().length === 0) {
    throw new TypeError("statement must be a non-empty string");
  }
  return appendEvent(log, {
    phase: "A",
    cascadeId,
    body: {
      creditTo,
      durable,
      explicit,
      anchorHash,
      provenanceTag,
      coinId,
      statement,
    },
  });
}

function carry(coin, extra) {
  return {
    cascadeId: coin.cascadeId,
    anchorHash: coin.anchorHash,
    provenanceTag: coin.provenanceTag,
    coinId: coin.coinId,
    ...extra,
  };
}

/** The reference cascade: a solvent O → T → E → A with no clocks and no randomness. */
export function buildReferenceCascade() {
  const coin = mintCoin();
  let log = createLog();
  ({ log } = appendOrigin(log, coin));
  ({ log } = appendTransmission(log, carry(coin, { boundary: "vectorization" })));
  ({ log } = appendEcho(log, carry(coin, {
    echoSystem: "reference-echo",
    possessed: false,
    creditRef: coin.originId,
  })));
  ({ log } = appendAcknowledgment(log, carry(coin, {
    creditTo: coin.originId,
    durable: true,
    explicit: true,
    statement: `Credit: ${coin.originId}`,
  })));
  return { log, coin };
}
