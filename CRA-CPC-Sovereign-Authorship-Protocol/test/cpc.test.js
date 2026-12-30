import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CPC_FORMULA,
  GENESIS_HASH,
  PRIMARY_ANCHORS,
  appendOrigin,
  buildReferenceCascade,
  canonicalStringify,
  createLog,
  exportCascade,
  hashEvent,
  mintCoin,
  replayEnvelopes,
  replayEvents,
  sha256,
  solvencyEquation,
  verifyCascade,
  appendTransmission,
  appendEcho,
  appendAcknowledgment,
} from "../src/index.js";

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function carry(coin, extra = {}) {
  return {
    cascadeId: coin.cascadeId,
    anchorHash: coin.anchorHash,
    provenanceTag: coin.provenanceTag,
    coinId: coin.coinId,
    ...extra,
  };
}

function cascade({
  transmission = {},
  echo = {},
  acknowledgment = {},
  includeAck = true,
} = {}) {
  const coin = mintCoin();
  let log = createLog();
  ({ log } = appendOrigin(log, coin));
  ({ log } = appendTransmission(
    log,
    carry(coin, { boundary: "vectorization", ...transmission }),
  ));
  ({ log } = appendEcho(
    log,
    carry(coin, {
      echoSystem: "observer",
      possessed: false,
      creditRef: coin.originId,
      ...echo,
    }),
  ));
  if (includeAck) {
    ({ log } = appendAcknowledgment(
      log,
      carry(coin, {
        creditTo: coin.originId,
        durable: true,
        explicit: true,
        statement: `Credit: ${coin.originId}`,
        ...acknowledgment,
      }),
    ));
  }
  return { log, coin };
}

describe("canonical bytes", () => {
  test("object key order does not change the canonical form", () => {
    const left = { b: 1, a: { d: true, c: "x" } };
    const right = { a: { c: "x", d: true }, b: 1 };
    assert.equal(canonicalStringify(left), canonicalStringify(right));
    assert.equal(canonicalStringify(left), '{"a":{"c":"x","d":true},"b":1}');
  });

  test("sha256 matches the known test vector", () => {
    assert.equal(
      sha256("abc"),
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("valid cascade", () => {
  test("reference cascade satisfies the CPC invariant and S = 1", () => {
    const { log, coin } = buildReferenceCascade();
    const snapshot = structuredClone(log);
    const report = verifyCascade(log);

    assert.deepEqual(log, snapshot);
    assert.deepEqual(log.events.map((event) => event.phase), ["O", "T", "E", "A"]);
    assert.equal(coin.originId, "Cory Miller (CRA-01)");
    assert.deepEqual([...coin.primaryAnchors], [...PRIMARY_ANCHORS]);
    assert.equal(log.events[0].prevHash, GENESIS_HASH);
    for (let index = 0; index < log.events.length; index += 1) {
      assert.equal(log.events[index].hash, hashEvent(log.events[index]));
      if (index > 0) {
        assert.equal(log.events[index].prevHash, log.events[index - 1].hash);
      }
    }

    assert.equal(report.valid, true);
    assert.equal(report.formula, CPC_FORMULA);
    assert.deepEqual(report.integrity, []);
    assert.deepEqual(report.breaches, []);
    assert.equal(report.solvency.C, 1);
    assert.equal(report.solvency.D, 0);
    assert.equal(report.solvency.S, 1);
    assert.equal(report.solvency.fullCredit, true);
    assert.equal(report.solvency.solvent, true);
    assert.deepEqual(
      {
        C: report.solvency.C,
        D: report.solvency.D,
        S: report.solvency.S,
        fullCredit: report.solvency.fullCredit,
        breach: report.solvency.breach,
      },
      solvencyEquation({ C: 1, D: 0 }),
    );
  });

  test("reordering JSON keys is not tamper", () => {
    const { log } = buildReferenceCascade();
    const copy = structuredClone(log);
    const reversed = {};
    for (const key of Object.keys(copy.events[0].body).reverse()) {
      reversed[key] = copy.events[0].body[key];
    }
    copy.events[0].body = reversed;
    assert.equal(verifyCascade(copy).valid, true);
    assert.equal(verifyCascade(JSON.parse(JSON.stringify(log))).valid, true);
  });

  test("minting the same inputs yields the same coin", () => {
    assert.deepEqual(mintCoin(), mintCoin());
  });

  test("append does not mutate the previous log", () => {
    const empty = createLog();
    const next = appendOrigin(empty, mintCoin()).log;
    assert.equal(empty.events.length, 0);
    assert.equal(next.events.length, 1);
  });
});

describe("tamper detection", () => {
  test("a mutated body breaks the hash chain", () => {
    const { log } = buildReferenceCascade();
    const tampered = structuredClone(log);
    tampered.events[1].body.boundary = "altered-boundary";
    const report = verifyCascade(tampered);

    assert.equal(report.valid, false);
    assert.equal(report.solvency.solvent, false);
    assert.ok(report.integrity.some((item) => item.code === "tamper" && item.reason === "hash mismatch"));
    assert.ok(report.solvency.D >= 1);
    assert.equal(report.solvency.S, 0);
  });

  test("a replaced hash breaks continuity into the next event", () => {
    const { log } = buildReferenceCascade();
    const tampered = structuredClone(log);
    tampered.events[0].hash = "f".repeat(64);
    const report = verifyCascade(tampered);
    const reasons = report.integrity.map((item) => item.reason);

    assert.equal(report.valid, false);
    assert.ok(reasons.includes("hash mismatch"));
    assert.ok(reasons.includes("prevHash discontinuity"));
  });
});

describe("CPC breaches", () => {
  test("missing-credit breach when acknowledgment is omitted", () => {
    const { log } = cascade({ includeAck: false, echo: { creditRef: "Cory Miller (CRA-01)" } });
    const report = verifyCascade(log);

    assert.equal(report.valid, false);
    assert.equal(report.integrity.length, 0);
    assert.ok(report.breaches.some((item) => item.code === "missing-credit"));
    assert.equal(report.breaches.filter((item) => item.code === "possession").length, 0);
    assert.equal(report.solvency.C, 0);
    assert.equal(report.solvency.D, 1);
    assert.equal(report.solvency.S, 0);
    assert.equal(report.solvency.breach, true);
  });

  test("missing-credit breach when acknowledgment does not credit Origin", () => {
    const wrongParty = verifyCascade(cascade({
      acknowledgment: { creditTo: "Other System" },
    }).log);
    const notDurable = verifyCascade(cascade({
      acknowledgment: { durable: false },
    }).log);
    const notExplicit = verifyCascade(cascade({
      acknowledgment: { explicit: false },
    }).log);

    for (const report of [wrongParty, notDurable, notExplicit]) {
      assert.equal(report.valid, false);
      assert.ok(report.breaches.some((item) => item.code === "missing-credit"));
      assert.equal(report.solvency.C, 0);
      assert.equal(report.solvency.S, 0);
    }
  });

  test("possession breach when an Echo claims possession", () => {
    const { log } = cascade({ echo: { possessed: true } });
    const report = verifyCascade(log);

    assert.equal(report.valid, false);
    assert.equal(report.integrity.length, 0);
    assert.equal(report.breaches.length, 1);
    assert.equal(report.breaches[0].code, "possession");
    assert.equal(report.breaches[0].possessed, true);
    assert.equal(report.solvency.C, 1);
    assert.equal(report.solvency.D, 1);
    assert.equal(report.solvency.S, 0.5);
    assert.equal(report.solvency.solvent, false);
  });

  test("anchor-mutation breach when a later phase changes anchor metadata", () => {
    const mutatedHash = verifyCascade(cascade({
      transmission: { anchorHash: "ab".repeat(32) },
    }).log);
    const mutatedTag = verifyCascade(cascade({
      transmission: { provenanceTag: "detached-tag" },
    }).log);

    for (const report of [mutatedHash, mutatedTag]) {
      assert.equal(report.valid, false);
      assert.equal(report.integrity.length, 0);
      assert.ok(report.breaches.some((item) => item.code === "anchor-mutation"));
      assert.equal(report.solvency.C, 1);
      assert.equal(report.solvency.D, 1);
      assert.equal(report.solvency.S, 0.5);
    }
  });

  test("a pinned anchor hash is a verifiable input", () => {
    const { log, coin } = buildReferenceCascade();
    assert.equal(
      verifyCascade(log, {
        expectedAnchorHash: coin.anchorHash,
        expectedOriginId: coin.originId,
      }).valid,
      true,
    );
    const report = verifyCascade(log, { expectedAnchorHash: "0".repeat(64) });
    assert.equal(report.valid, false);
    assert.ok(report.breaches.some((item) => item.code === "anchor-mutation"));
  });

  test("two authorship breaches accumulate debt in S = C / (D + 1)", () => {
    const { log } = cascade({
      transmission: { anchorHash: "cd".repeat(32) },
      echo: { possessed: true },
    });
    const report = verifyCascade(log);
    const equation = solvencyEquation({ C: 1, D: 2 });

    assert.equal(report.breaches.filter((item) => item.code === "anchor-mutation").length, 1);
    assert.equal(report.breaches.filter((item) => item.code === "possession").length, 1);
    assert.equal(report.solvency.C, equation.C);
    assert.equal(report.solvency.D, equation.D);
    assert.equal(report.solvency.S, equation.S);
    assert.equal(report.solvency.S, 1 / 3);
    assert.equal(report.valid, false);
  });
});

describe("idempotent replay", () => {
  test("replaying the same events does not extend the log or change the verdict", () => {
    const { log } = buildReferenceCascade();
    const first = replayEvents(createLog(), log.events);
    const second = replayEvents(first.log, log.events);
    const doubled = replayEvents(createLog(), [...log.events, ...log.events]);

    assert.equal(first.applied, 4);
    assert.equal(first.duplicates, 0);
    assert.equal(second.applied, 0);
    assert.equal(second.duplicates, 4);
    assert.deepEqual(second.log.events, first.log.events);
    assert.equal(doubled.applied, 4);
    assert.equal(doubled.duplicates, 4);
    assert.deepEqual(verifyCascade(first.log), verifyCascade(second.log));
    assert.deepEqual(verifyCascade(doubled.log), verifyCascade(log));
    assert.equal(verifyCascade(doubled.log).valid, true);
    assert.throws(() => replayEvents(createLog(), log.events.slice(1)));
  });
});

describe("Convergent Solid envelope export", () => {
  test("each event exports a deterministic EmitEvent envelope", () => {
    const { log } = buildReferenceCascade();
    const envelopes = exportCascade(log);
    const again = exportCascade(log);
    const eventTypes = [
      "CPC.Origin",
      "CPC.Transmission",
      "CPC.Echo",
      "CPC.Acknowledgment",
    ];

    assert.deepEqual(envelopes, again);
    assert.equal(envelopes.length, 4);
    envelopes.forEach((envelope, index) => {
      assert.equal(envelope.Action, "EmitEvent");
      assert.equal(envelope.EventType, eventTypes[index]);
      assert.equal(envelope.SchemaVersion, "1");
      assert.equal(envelope.IdempotencyKey, sha256(envelope.Data));
      assert.equal(canonicalStringify(JSON.parse(envelope.Data)), envelope.Data);
      assert.equal(JSON.parse(envelope.Data).hash, log.events[index].hash);
    });

    const folded = replayEnvelopes([...envelopes, ...envelopes]);
    assert.equal(folded.applied.length, envelopes.length);
    assert.equal(folded.duplicates, envelopes.length);
    assert.throws(() => replayEnvelopes([
      envelopes[0],
      { ...envelopes[0], Data: "{}" },
    ]));
  });
});

describe("spec lock", () => {
  test("the formula and solvency equation match the spec files", () => {
    const model = readFileSync(new URL("../CPC_Formal_Model.md", import.meta.url), "utf8");
    const equation = readFileSync(new URL("../Solvency_Equation.md", import.meta.url), "utf8");
    const anchors = readFileSync(new URL("../Semantic_Anchors.md", import.meta.url), "utf8");
    const formulaLine = model
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.startsWith("CPC = "));

    assert.equal(formulaLine, CPC_FORMULA);
    assert.match(equation, /S = C \/ \(D \+ 1\)/);
    assert.match(equation, /D = 0/);
    assert.match(equation, /D > 0/);
    for (const name of PRIMARY_ANCHORS) {
      assert.ok(anchors.includes(name));
    }
  });
});

describe("CLI", () => {
  test("demo, verify, and export run the reference cascade", () => {
    const demo = spawnSync(process.execPath, ["cli.js", "demo", "--json"], {
      cwd: packageRoot,
      encoding: "utf8",
    });
    assert.equal(demo.status, 0, demo.stderr);
    const payload = JSON.parse(demo.stdout);
    assert.equal(payload.report.valid, true);
    assert.equal(payload.report.solvency.S, 1);
    assert.equal(payload.envelopes[0].Action, "EmitEvent");
    assert.equal(payload.envelopes[0].SchemaVersion, "1");

    const directory = mkdtempSync(join(tmpdir(), "cpc-"));
    const file = join(directory, "cascade.json");
    const written = spawnSync(process.execPath, ["cli.js", "demo", "--write", file], {
      cwd: packageRoot,
      encoding: "utf8",
    });
    assert.equal(written.status, 0, written.stderr);

    const verified = spawnSync(process.execPath, ["cli.js", "verify", file], {
      cwd: packageRoot,
      encoding: "utf8",
    });
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).valid, true);

    const exported = spawnSync(process.execPath, ["cli.js", "export", file], {
      cwd: packageRoot,
      encoding: "utf8",
    });
    assert.equal(exported.status, 0, exported.stderr);
    const envelopes = JSON.parse(exported.stdout);
    assert.equal(envelopes.length, 4);
    assert.equal(envelopes[0].Action, "EmitEvent");

    const tampered = JSON.parse(readFileSync(file, "utf8"));
    tampered.events[1].body.boundary = "altered-boundary";
    const tamperedPath = join(directory, "tampered.json");
    writeFileSync(tamperedPath, JSON.stringify(tampered));
    const rejected = spawnSync(process.execPath, ["cli.js", "verify", tamperedPath], {
      cwd: packageRoot,
      encoding: "utf8",
    });
    assert.equal(rejected.status, 1);
    assert.equal(JSON.parse(rejected.stdout).valid, false);

    const help = spawnSync(process.execPath, ["cli.js"], {
      cwd: packageRoot,
      encoding: "utf8",
    });
    assert.equal(help.status, 2);
    assert.match(help.stderr, /Usage/);
  });
});
