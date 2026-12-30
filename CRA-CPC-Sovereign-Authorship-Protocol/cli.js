#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import {
  buildReferenceCascade,
  exportCascade,
  verifyCascade,
} from "./src/index.js";

function usage() {
  return [
    "Usage: node cli.js <demo|verify|export> [file] [--json] [--write path]",
    "",
    "  demo                 Build the reference O → T → E → A cascade and verify it",
    "  demo --write <file>  Also write that cascade log as JSON",
    "  verify <file>        Replay a cascade log and print the verifier report",
    "  export <file>        Print Convergent Solid envelopes for each event",
    "",
    "demo exits 0 only when the reference cascade is solvent (S = 1).",
    "verify exits 0 when the log is solvent and 1 when it is not.",
    "The CLI never submits an envelope. A person decides that.",
  ].join("\n");
}

function parseArgs(argv) {
  const args = [...argv];
  const cmd = args.shift() ?? "";
  const flags = { json: false, write: null };
  const positional = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--json") {
      flags.json = true;
    } else if (arg === "--write") {
      const path = args[index + 1];
      if (!path || path.startsWith("-")) {
        throw new Error("--write requires a path");
      }
      flags.write = path;
      index += 1;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown flag ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { cmd, flags, file: positional[0] ?? null };
}

function readLog(file) {
  if (!file) {
    throw new Error("a cascade log path is required");
  }
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  if (!parsed || !Array.isArray(parsed.events)) {
    throw new Error("cascade log must be a JSON object with an events array");
  }
  return parsed;
}

function printHumanDemo(log, report, envelopes) {
  const phases = log.events.map((event) => event.phase).join(" → ");
  const origin = log.events[0]?.body ?? {};
  console.log("CPC reference cascade");
  console.log(`phases: ${phases}`);
  console.log(`origin: ${origin.originId}`);
  console.log(`coin: ${origin.coinId}`);
  console.log(`anchor: ${origin.anchorHash}`);
  console.log(`formula: ${report.formula}`);
  console.log(
    `solvency: C=${report.solvency.C} D=${report.solvency.D} S=${report.solvency.S} solvent=${report.solvency.solvent}`,
  );
  console.log(`valid: ${report.valid}`);
  for (const event of log.events) {
    console.log(`  ${event.phase} #${event.seq} ${event.hash}`);
  }
  console.log("Convergent Solid envelope [0]:");
  console.log(JSON.stringify(envelopes[0], null, 2));
}

function main(argv) {
  const { cmd, flags, file } = parseArgs(argv);

  if (cmd === "demo") {
    const { log } = buildReferenceCascade();
    const report = verifyCascade(log);
    const envelopes = exportCascade(log);
    if (flags.write) {
      writeFileSync(flags.write, `${JSON.stringify(log, null, 2)}\n`);
    }
    if (flags.json) {
      console.log(JSON.stringify({ log, report, envelopes }, null, 2));
    } else {
      printHumanDemo(log, report, envelopes);
      if (flags.write) console.log(`wrote ${flags.write}`);
    }
    return report.valid ? 0 : 1;
  }

  if (cmd === "verify") {
    const log = readLog(file);
    const report = verifyCascade(log);
    console.log(JSON.stringify(report, null, 2));
    return report.valid ? 0 : 1;
  }

  if (cmd === "export") {
    const log = readLog(file);
    console.log(JSON.stringify(exportCascade(log), null, 2));
    return 0;
  }

  console.error(usage());
  return 2;
}

function invokedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
}

export { main, usage };
