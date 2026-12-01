import { chmod, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const gitDir = join(process.cwd(), ".git");
if (!existsSync(gitDir)) {
  console.log("[hooks] No .git directory found, skipping hook installation.");
  process.exit(0);
}

const hooksDir = join(gitDir, "hooks");
await mkdir(hooksDir, { recursive: true });

const hooks = {
  "pre-commit": "#!/usr/bin/env sh\npnpm pre-commit\n",
  "pre-push": "#!/usr/bin/env sh\npnpm pre-push\n",
};

for (const [name, content] of Object.entries(hooks)) {
  const target = join(hooksDir, name);
  await writeFile(target, content, "utf8");
  await chmod(target, 0o755);
}

console.log("[hooks] Installed .git/hooks/pre-commit and .git/hooks/pre-push");
