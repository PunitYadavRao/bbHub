import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { freePorts } from "./free-ports.mjs";

const DEV_PORTS = [3000, 3001, 4000, 4101, 4102, 4103, 4104, 8787];

console.log(`[dev] Ensuring ports ${DEV_PORTS.join(", ")} are free...`);
await freePorts(DEV_PORTS, { verbose: false });

const binDir = path.join(process.cwd(), "node_modules", ".bin");
const env = {
  ...process.env,
  PATH: `${binDir}:${process.env.PATH || ""}`,
};

const turboArgs = ["run", "dev", ...process.argv.slice(2)];

const child = spawn("turbo", turboArgs, {
  env,
  stdio: "inherit",
  detached: true,
});

let isShuttingDown = false;

async function terminate(signal) {
  if (isShuttingDown) {
    try {
      if (child.pid) process.kill(-child.pid, "SIGKILL");
    } catch {}
    await freePorts(DEV_PORTS, { verbose: false });
    process.exit(1);
  }

  isShuttingDown = true;
  console.log(`\n[dev] Received ${signal}. Stopping all development servers...`);

  try {
    if (child.pid) {
      process.kill(-child.pid, "SIGINT");
    }
  } catch {}

  const start = Date.now();
  while (Date.now() - start < 1500) {
    if (child.exitCode !== null || child.killed) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  try {
    if (child.pid) {
      process.kill(-child.pid, "SIGKILL");
    }
  } catch {}

  await freePorts(DEV_PORTS, { verbose: false });
  console.log(`[dev] All dev servers stopped and ports ${DEV_PORTS.join(", ")} freed.`);
  process.exit(0);
}

process.on("SIGINT", () => terminate("SIGINT"));
process.on("SIGTERM", () => terminate("SIGTERM"));
process.on("SIGHUP", () => terminate("SIGHUP"));

child.on("error", async (err) => {
  console.error("[dev] Failed to start turbo dev:", err);
  await freePorts(DEV_PORTS, { verbose: false });
  process.exit(1);
});

child.on("exit", async (code) => {
  if (!isShuttingDown) {
    await freePorts(DEV_PORTS, { verbose: false });
    process.exit(code ?? 0);
  }
});
