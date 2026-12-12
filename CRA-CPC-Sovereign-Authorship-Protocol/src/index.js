/**
 * CRA / CPC reference module.
 *
 * Records a Cognitive Coin through Origin → Transmission → Echo → Acknowledgment,
 * hashes each step into an append-only chain, and checks the result from outside
 * the record: chain continuity, anchor integrity, the CPC invariant, and the
 * solvency equation. Export builds a Convergent Solid envelope. It does not
 * submit one. Submission is a human decision.
 */

export {
  CPC_FORMULA,
  DEFAULT_ORIGIN_ID,
  DEFAULT_PROVENANCE_TAG,
  DEFAULT_SEMANTIC_ANCHOR,
  EVENT_TYPES,
  GENESIS_HASH,
  LOG_VERSION,
  PRIMARY_ANCHORS,
  SOLID_ACTION,
  SOLID_SCHEMA_VERSION,
} from "./constants.js";

export { canonicalStringify, sha256 } from "./canonical.js";

export {
  appendEvent,
  createLog,
  eventPreimage,
  hashEvent,
  replayEvents,
} from "./log.js";

export {
  anchorMaterial,
  appendAcknowledgment,
  appendEcho,
  appendOrigin,
  appendTransmission,
  buildReferenceCascade,
  coinIdentity,
  hashSemanticAnchor,
  mintCoin,
} from "./cascade.js";

export { solvencyEquation, verifyCascade } from "./verify.js";

export {
  exportCascade,
  replayEnvelopes,
  toSolidEnvelope,
} from "./solid.js";
