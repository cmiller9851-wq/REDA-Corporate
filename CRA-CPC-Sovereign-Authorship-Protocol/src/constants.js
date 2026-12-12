/** Protocol constants taken from the CPC / CRA spec files in this directory. */

export const LOG_VERSION = "CPC-1";

/** Previous-hash of the first event. Sixty-four hex zeros, not a hash of empty input. */
export const GENESIS_HASH = "0".repeat(64);

export const PHASES = Object.freeze(["O", "T", "E", "A"]);

export const PHASE_RANK = Object.freeze({
  O: 0,
  T: 1,
  E: 2,
  A: 3,
});

/** Primary anchors from Semantic_Anchors.md. Order is part of the anchor commitment. */
export const PRIMARY_ANCHORS = Object.freeze([
  "Throne",
  "Echo",
  "Coin",
  "Lineage",
  "Anchor",
]);

export const DEFAULT_SEMANTIC_ANCHOR = PRIMARY_ANCHORS.join(" · ");

/** Protocol anchor line: Origin: Cory Miller (CRA-01). */
export const DEFAULT_ORIGIN_ID = "Cory Miller (CRA-01)";

/** Protocol anchor line: Asset Class. */
export const DEFAULT_PROVENANCE_TAG =
  "Cognitive Coin / Semantic Anchor / Provenance Tag";

/** Formal constraint from CPC_Formal_Model.md. */
export const CPC_FORMULA =
  "CPC = { (O, T, E, A) | A = Credit(O) ∧ ¬Possess(E) }";

export const SOLID_ACTION = "EmitEvent";
export const SOLID_SCHEMA_VERSION = "1";

export const EVENT_TYPES = Object.freeze({
  O: "CPC.Origin",
  T: "CPC.Transmission",
  E: "CPC.Echo",
  A: "CPC.Acknowledgment",
});

export const EVENT_FIELDS = Object.freeze([
  "seq",
  "phase",
  "cascadeId",
  "prevHash",
  "body",
  "hash",
]);

export const HEX64 = /^[0-9a-f]{64}$/;
