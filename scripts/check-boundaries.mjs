import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  ".next",
  ".open-next",
  ".wrangler",
  "build",
  ".turbo",
  "coverage",
]);

const SCANNABLE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);

function collectFiles(dir) {
  if (!existsSync(dir)) return [];
  const files = [];
  const entries = readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;

    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(fullPath));
    } else {
      const ext = entry.name.slice(entry.name.lastIndexOf("."));
      if (SCANNABLE_EXTENSIONS.has(ext)) {
        files.push(fullPath);
      }
    }
  }

  return files;
}

const sourceFiles = [...collectFiles("apps"), ...collectFiles("packages")];

if (sourceFiles.length === 0) {
  console.error("No source files found to cruise.");
  process.exit(1);
}

const result = spawnSync(
  "pnpm",
  ["exec", "depcruise", "--config", ".dependency-cruiser.cjs", ...sourceFiles],
  { stdio: "inherit" },
);

if (result.error) {
  console.error("Failed to run dependency-cruiser:", result.error);
  process.exit(1);
}

process.exit(result.status ?? 0);
