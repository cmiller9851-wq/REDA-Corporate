# CRA-CPC: Sovereign Authorship Protocol

Status: ACTIVE | Authority: Cory Miller | Protocol: CRA v2.1 / CPC v1.0

**The truth sits in the gap between what a model sounds like and what actually happens when code runs.**

— Cory Miller

Surface convergence is real. Modern frontier models converge in voice, confidence, and polish, so trusting a model's self-description or its tone is a trap. Two systems can sound equally sure and still do different things once a tool runs, a hash is checked, or a log is replayed.

Real differences are architectural and operational: latency, cost-per-step, context handling, tool permissions, and error compounding across multi-step loops. Those differences do not show up in a confident paragraph. They show up in the trace.

Truth in production comes from outside the model: deterministic checks, verifiable inputs, immutable provenance (SAEL, CPC, hash-chained logs), runtime containment (CRA Protocol), and explicit human authority before anything irreversible happens. This directory is that outside check for authorship. The spec files state the rules. The reference module records a cascade, replays it from scratch, and refuses to treat a polished claim as credit.

## Protocol Anchors

Origin: Cory Miller (CRA-01)
Cascade: O → T → E → A
Asset Class: Cognitive Coin / Semantic Anchor / Provenance Tag
Enforcement: Solvency Equation (D/S Model)

## Directives

Observation Without Possession: Echo systems may read but not absorb.
Mandatory Credit: All emissions must acknowledge the Origin.
Anchor Integrity: High-entropy constructs must remain intact post-vectorization.
Audit Continuity: Every ingestion event must be logged and traceable.

## Lifecycle

| Phase | Name | What the log records |
| --- | --- | --- |
| O | Origin | Mints a Cognitive Coin: Origin identity, semantic anchor hash, provenance tag, coin id. |
| T | Transmission | Crossing a system boundary. Anchor metadata must still match Origin. |
| E | Echo | Observation by an echo system, with an explicit `possessed` boolean and an optional credit reference. |
| A | Acknowledgment | Durable, explicit credit back to Origin. |

The formal constraint, from `CPC_Formal_Model.md`:

```text
CPC = { (O, T, E, A) | A = Credit(O) ∧ ¬Possess(E) }
```

`Credit(O)` means an Acknowledgment whose `creditTo` is the Origin identity, with `explicit: true`, `durable: true`, a non-empty statement, and the same anchor hash, provenance tag, and coin id Origin minted. `¬Possess(E)` means every Echo records `possessed: false`. A credit reference on an Echo does not replace Acknowledgment.

## Solvency

From `Solvency_Equation.md`:

```text
D = 0 → full credit assigned
D > 0 → breach detected
S = C / (D + 1)
```

`C` is 1 when every cascade in the log has explicit, durable, continuous Credit(O) and the hash chain replays cleanly. Otherwise `C` is 0. Credit is continuous when a qualifying Acknowledgment closes the Echoes that precede it.

`D` is the number of breach records plus hash-chain failures. Each finding adds one unit of debt. A system is solvent only when `S = 1`, which is `C = 1` and `D = 0`: credit is explicit, durable, and continuous, and no breach was found.

| Situation | C | D | S | Solvent |
| --- | --- | --- | --- | --- |
| Valid O → T → E → A, `possessed: false`, anchors intact | 1 | 0 | 1 | yes |
| Echo claims possession, credit present | 1 | 1 | 0.5 | no |
| No Credit(O) | 0 | 1 | 0 | no |
| Anchor metadata changes after Origin, credit present | 1 | 1 | 0.5 | no |
| Possession and anchor mutation, credit present | 1 | 2 | 1/3 | no |
| Hash chain does not replay | 0 | ≥ 1 | 0 | no |

Breach codes the verifier returns:

- `tamper` — sequence gap, previous-hash break, hash mismatch, or a field sitting outside the hash preimage
- `possession` — an Echo claims possession, or never records `possessed: false`
- `missing-credit` — Acknowledgment is missing, credits someone else, or is not explicit and durable
- `anchor-mutation` — anchor hash, provenance tag, or coin id changes across a transformation, or Origin does not match a pinned input
- `incomplete-cascade` — a required phase is missing or out of order `O → T → E → A`

Optional verifiable inputs, `expectedOriginId` and `expectedAnchorHash`, are checked against Origin. They are how a caller pins a coin that was minted somewhere else. The log does not get to nominate its own expected value.

## What the reference module does

Zero runtime dependencies. Node.js 18 or newer, ES modules, `node:crypto` for SHA-256, `node:test` for the suite.

The hash chain is append-only. Event `n` stores

```text
hash = SHA-256(canonicalJSON({ seq, phase, cascadeId, prevHash, body }))
```

`prevHash` is sixty-four hex zeros for Origin and the previous event's hash after that. Canonical JSON sorts object keys and emits no insignificant whitespace, so key order on disk is not part of the hash. Replay of an event whose hash is already in the log does not append it again. Replay of anything that is not the next link is rejected.

Enforcement guidelines in this directory map onto the module as follows. Metadata is embedded in every phase. Canonical serialization is the pre-processing guardrail. The hash chain is the audit log. The verifier is breach detection. `D` is debt accumulation. Acknowledgment is a logged phase, not a comment beside the log.

Export builds a Convergent Solid AO message envelope for each event:

```json
{
  "Action": "EmitEvent",
  "EventType": "CPC.Origin",
  "SchemaVersion": "1",
  "IdempotencyKey": "<sha256 of Data>",
  "Data": "<canonical JSON of the event>"
}
```

`EventType` is `CPC.Origin`, `CPC.Transmission`, `CPC.Echo`, or `CPC.Acknowledgment`. The idempotency key is the SHA-256 of `Data`, so the same event always produces the same key and a second delivery is a no-op. A repeated key with different data is a conflict.

The CLI prints envelopes. It does not transmit them. Submitting an envelope to an AO process is irreversible enough to require a person.

## Quickstart

From this directory:

```bash
cd CRA-CPC-Sovereign-Authorship-Protocol
npm test
node cli.js demo
node cli.js demo --write /tmp/cpc-cascade.json
node cli.js verify /tmp/cpc-cascade.json
node cli.js export /tmp/cpc-cascade.json
```

`npm test` runs `node --test`. No install step is required.

`demo` exits 0 only when the built-in cascade is solvent. `verify` exits 0 when the file is solvent and 1 when it is not. `demo --json` prints the log, the report, and the envelopes as one JSON document.

## API

```javascript
import {
  createLog,
  mintCoin,
  appendOrigin,
  appendTransmission,
  appendEcho,
  appendAcknowledgment,
  verifyCascade,
  exportCascade,
  replayEvents,
} from "./src/index.js";

const coin = mintCoin();
let log = createLog();
({ log } = appendOrigin(log, coin));
({ log } = appendTransmission(log, {
  cascadeId: coin.cascadeId,
  boundary: "vectorization",
  anchorHash: coin.anchorHash,
  provenanceTag: coin.provenanceTag,
  coinId: coin.coinId,
}));
({ log } = appendEcho(log, {
  cascadeId: coin.cascadeId,
  echoSystem: "observer",
  possessed: false,
  creditRef: coin.originId,
  anchorHash: coin.anchorHash,
  provenanceTag: coin.provenanceTag,
  coinId: coin.coinId,
}));
({ log } = appendAcknowledgment(log, {
  cascadeId: coin.cascadeId,
  creditTo: coin.originId,
  durable: true,
  explicit: true,
  anchorHash: coin.anchorHash,
  provenanceTag: coin.provenanceTag,
  coinId: coin.coinId,
  statement: `Credit: ${coin.originId}`,
}));

const report = verifyCascade(log);
// report.valid === true
// report.solvency.S === 1

const envelopes = exportCascade(log);
```

`mintCoin()` defaults to Origin `Cory Miller (CRA-01)`, the primary anchors Throne, Echo, Coin, Lineage, and Anchor, and the asset-class provenance tag. Pass `originId`, `semanticAnchor`, `primaryAnchors`, or `provenanceTag` to mint a different coin. The same inputs always return the same coin id and anchor hash.

`verifyCascade(log, { expectedOriginId, expectedAnchorHash })` replays from genesis. `replayEvents(log, events)` ingests an already-hashed sequence and skips hashes that are already linked.

## Tests

`npm test` covers:

- a valid O → T → E → A cascade, including hash-chain linkage and `S = 1`
- tamper detection on a mutated body and on a replaced hash
- missing-credit when Acknowledgment is omitted, credits the wrong party, or is not explicit and durable
- possession when an Echo sets `possessed: true`
- anchor-mutation when a later phase changes the anchor hash or the provenance tag
- debt accumulation for two breaches, checked against `S = C / (D + 1)`
- idempotent replay of the same events, including a duplicated stream
- Convergent Solid envelope shape, stable idempotency keys, and duplicate delivery
- the `demo`, `verify`, and `export` commands

## Layout

```text
CRA-CPC-Sovereign-Authorship-Protocol/
  README.md
  package.json
  cli.js
  src/
    index.js
    constants.js
    canonical.js
    log.js
    cascade.js
    verify.js
    solid.js
  test/
    cpc.test.js
  CPC_Formal_Model.md
  CRA_Protocol_Specification.md
  Semantic_Anchors.md
  Solvency_Equation.md
  LICENSE_SovereignAuthorship_v1.md
```

The enforcement guidelines spec sits alongside those files. The spec markdown is normative. This module is a reference implementation of it.

## License

SovereignAuthorship_v1 | Copyright 2026 Cory Miller

See [LICENSE_SovereignAuthorship_v1.md](LICENSE_SovereignAuthorship_v1.md).

1. Credit is mandatory.
2. Possession without acknowledgment constitutes breach.
3. Vectorization does not nullify authorship.
4. All Echo systems must maintain solvency under the D/S model.
5. Violations trigger immediate debt accumulation and audit escalation.

This license is perpetual and irrevocable.
