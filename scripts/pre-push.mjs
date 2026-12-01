#!/usr/bin/env node
import { execSync } from "node:child_process";
import process from "node:process";

const GATES = [
  { name: "Secret Scan", command: "pnpm security:scan" },
  { name: "Code Formatting", command: "pnpm format:check" },
  { name: "Architectural Boundaries", command: "pnpm boundaries" },
  { name: "Code Linting", command: "pnpm lint" },
  { name: "Monorepo Typecheck", command: "pnpm typecheck" },
  { name: "Unit & Integration Tests", command: "pnpm test" },
  { name: "Package Export Surface", command: "pnpm exports:check" },
];

console.log("\x1b[1m\x1b[36m====================================================\x1b[0m");
console.log("\x1b[1m\x1b[36m  🚀 BBHUB PRE-PUSH GATE                            \x1b[0m");
console.log("\x1b[1m\x1b[36m====================================================\x1b[0m\n");

const overallStart = Date.now();

for (const gate of GATES) {
  process.stdout.write(`\x1b[33m⏳ [RUNNING]\x1b[0m ${gate.name} (${gate.command})... `);
  const start = Date.now();
  try {
    execSync(gate.command, { stdio: "pipe", encoding: "utf8" });
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`\x1b[32m✔ PASSED\x1b[0m \x1b[90m(${elapsed}s)\x1b[0m`);
  } catch (err) {
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`\x1b[31m✖ FAILED\x1b[0m \x1b[90m(${elapsed}s)\x1b[0m`);
    console.error("\x1b[31m------------------- ERROR LOGS -------------------\x1b[0m");
    if (err.stdout) console.error(err.stdout);
    if (err.stderr) console.error(err.stderr);
    console.error("\x1b[31m--------------------------------------------------\x1b[0m\n");
    process.exit(1);
  }
}

const totalElapsed = ((Date.now() - overallStart) / 1000).toFixed(2);
console.log(
  `\n\x1b[1m\x1b[32m🎉 ALL PRE-PUSH GATES PASSED in ${totalElapsed}s! Pushing...\x1b[0m\n`,
);
