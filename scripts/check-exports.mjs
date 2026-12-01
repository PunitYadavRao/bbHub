import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const packageDirectories = await readdir(join(root, "packages"), { withFileTypes: true });

for (const directory of packageDirectories.filter((entry) => entry.isDirectory())) {
  const packageDirectory = join(root, "packages", directory.name);
  let rawPackageJson;
  try {
    rawPackageJson = await readFile(join(packageDirectory, "package.json"), "utf8");
  } catch {
    continue;
  }
  const packageJson = JSON.parse(rawPackageJson);
  for (const [subpath, config] of Object.entries(packageJson.exports ?? {})) {
    assert.equal(
      typeof config,
      "object",
      `${packageJson.name} ${subpath} must use conditional exports`,
    );
    await access(join(packageDirectory, config.import));
    await access(join(packageDirectory, config.types));
    await import(pathToFileURL(join(packageDirectory, config.import)).href);
  }
}

console.log("Package export surface: green");
