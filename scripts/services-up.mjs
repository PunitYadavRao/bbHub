import { spawnSync } from "node:child_process";
import { freePorts } from "./free-ports.mjs";

const DOCKER_SERVICES_PORTS = [5432, 6379, 1025, 8025];

function runComposeUp() {
  return spawnSync("docker", ["compose", "up", "-d", "--wait"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

console.log("[services-up] Starting services with docker compose up -d...");
let result = runComposeUp();

if (result.status !== 0) {
  const combinedOutput = `${result.stdout || ""}\n${result.stderr || ""}`.trim();
  const isPortConflict =
    combinedOutput.includes("port is already allocated") ||
    combinedOutput.includes("address already in use") ||
    combinedOutput.includes("Bind for") ||
    combinedOutput.includes("driver failed programming external connectivity");

  if (isPortConflict) {
    console.warn("\n⚠️  Port conflict detected while starting services:");
    console.warn(combinedOutput);
    console.log("\n🧹 Auto-closing conflicting ports and stopping conflicting containers...");

    await freePorts(DOCKER_SERVICES_PORTS, {
      stopConflictingContainers: true,
      excludeContainerPrefix: "bbhub-",
      verbose: true,
    });

    console.log("[services-up] Cleaning up previous partial compose state...");
    spawnSync("docker", ["compose", "down"], { stdio: "ignore" });

    console.log("[services-up] Retrying docker compose up -d --wait...");
    const retryResult = spawnSync("docker", ["compose", "up", "-d", "--wait"], {
      stdio: "inherit",
    });

    if (retryResult.status !== 0) {
      console.error("❌ Failed to start services on retry.");
      process.exit(retryResult.status ?? 1);
    }
  } else {
    process.stderr.write(`${combinedOutput}\n`);
    process.exit(result.status ?? 1);
  }
} else {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
}

console.log("✅ Services started successfully.");
