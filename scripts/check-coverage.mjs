import { access, readFile } from "node:fs/promises";
import { join } from "node:path";

const thresholds = {
  "packages/config": { lines: 60, branches: 50 },
  "packages/contracts": { lines: 70, branches: 50 },
  "packages/ranking": { lines: 85, branches: 75 },
  "packages/auth": { lines: 70, branches: 60 },
  "packages/moderation": { lines: 75, branches: 65 },
  "packages/media": { lines: 60, branches: 50 },
};

for (const [directory, minimum] of Object.entries(thresholds)) {
  const file = join(directory, "coverage/coverage-summary.json");
  await access(file);
  const summary = JSON.parse(await readFile(file, "utf8")).total;
  for (const metric of ["lines", "branches"]) {
    const actual = Number(summary[metric].pct);
    if (!Number.isFinite(actual) || actual < minimum[metric]) {
      throw new Error(
        `${directory} ${metric} coverage ${actual}% is below the ${minimum[metric]}% minimum`,
      );
    }
  }
  console.log(`${directory}: lines ${summary.lines.pct}% / branches ${summary.branches.pct}%`);
}
