import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, readFile, readlink } from "node:fs/promises";

const run = promisify(execFile);
const { stdout } = await run("git", ["ls-files", "-z"]);
const files = stdout.split("\0").filter(Boolean);
const patterns = [
  /-----BEGIN (?:RSA|EC|OPENSSH|DSA|PRIVATE) KEY-----/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bsk_live_[A-Za-z0-9]{16,}\b/,
  /\bsk-[A-Za-z0-9]{32,}\b/,
  /\bre_[A-Za-z0-9]{24,}\b/,
];
const findings = [];
let checked = 0;

for (const file of files) {
  let metadata;
  try {
    metadata = await lstat(file);
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      continue; // File deleted in working tree but not yet staged
    }
    throw err;
  }
  checked += 1;
  const content = metadata.isSymbolicLink()
    ? await readlink(file, "utf8")
    : await readFile(file, "utf8");
  if (patterns.some((pattern) => pattern.test(content))) findings.push(file);
}

if (findings.length) {
  throw new Error(`Possible secret material found in: ${findings.join(", ")}`);
}
console.log(`Secret scan: green (${checked} existing tracked files checked)`);
