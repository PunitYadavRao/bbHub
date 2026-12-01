import { spawnSync } from "node:child_process";

export const BBHUB_PORTS = [5432, 6379, 1025, 8025, 3000, 3001, 4000, 4101, 4102, 4103, 4104, 8787];

function runCommand(cmd, args = []) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    success: result.status === 0,
    stdout: (result.stdout || "").trim(),
    stderr: (result.stderr || "").trim(),
  };
}

function parseContainerPorts(portsStr) {
  const ports = new Set();
  const regex = /:(\d+)(?:-(\d+))?->/g;
  let match;
  while ((match = regex.exec(portsStr)) !== null) {
    const start = Number.parseInt(match[1], 10);
    const end = match[2] ? Number.parseInt(match[2], 10) : start;
    for (let p = start; p <= end; p++) {
      ports.add(p);
    }
  }
  return ports;
}

/**
 * Frees specified ports by stopping conflicting Docker containers,
 * Homebrew background services, and stray host processes.
 */
export async function freePorts(portsToFree = BBHUB_PORTS, options = {}) {
  const {
    stopConflictingContainers = true,
    stopAllMatchingContainers = false,
    excludeContainerPrefix = null,
    verbose = true,
  } = options;

  const targetPorts = new Set(portsToFree.map(Number));
  if (verbose) {
    console.log(`[free-ports] Checking ports: ${[...targetPorts].join(", ")}`);
  }

  // 1. Stop conflicting Docker containers
  if (stopConflictingContainers || stopAllMatchingContainers) {
    const dockerPs = runCommand("docker", ["ps", "--format", "{{.ID}}\t{{.Names}}\t{{.Ports}}"]);

    if (dockerPs.success && dockerPs.stdout) {
      const lines = dockerPs.stdout.split("\n").filter(Boolean);
      for (const line of lines) {
        const [id, name, portsStr] = line.split("\t");
        if (!id || !name || !portsStr) continue;

        if (
          !stopAllMatchingContainers &&
          excludeContainerPrefix &&
          name.startsWith(excludeContainerPrefix)
        ) {
          continue;
        }

        const containerPorts = parseContainerPorts(portsStr);
        const hasOverlap = [...containerPorts].some((p) => targetPorts.has(p));

        if (hasOverlap) {
          if (verbose) {
            console.log(
              `[free-ports] Stopping conflicting Docker container ${name} (${id}) using ports: ${[
                ...containerPorts,
              ]
                .filter((p) => targetPorts.has(p))
                .join(", ")}`,
            );
          }
          runCommand("docker", ["stop", id]);
        }
      }
    }
  }

  // 2. Stop Homebrew services if Postgres or Redis ports are requested
  if (targetPorts.has(6379)) {
    const brewList = runCommand("brew", ["services", "list"]);
    if (brewList.success && brewList.stdout.includes("redis")) {
      const redisLine = brewList.stdout.split("\n").find((l) => l.startsWith("redis"));
      if (redisLine && redisLine.includes("started")) {
        if (verbose) console.log("[free-ports] Stopping Homebrew redis service...");
        runCommand("brew", ["services", "stop", "redis"]);
      }
    }
  }

  if (targetPorts.has(5432)) {
    const brewList = runCommand("brew", ["services", "list"]);
    if (brewList.success) {
      const pgLines = brewList.stdout
        .split("\n")
        .filter((l) => l.startsWith("postgresql") && l.includes("started"));
      for (const pgLine of pgLines) {
        const serviceName = pgLine.split(/\s+/)[0];
        if (!serviceName) continue;
        if (verbose) console.log(`[free-ports] Stopping Homebrew ${serviceName} service...`);
        runCommand("brew", ["services", "stop", serviceName]);
      }
    }
  }

  // 3. Kill stray host processes listening on target ports (excluding Docker backend)
  for (const port of targetPorts) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const lsof = runCommand("lsof", ["-nP", "-ti", `:${port}`]);
      if (!lsof.success || !lsof.stdout) break;

      const pids = lsof.stdout.split("\n").filter(Boolean);
      let killedAny = false;

      for (const pidStr of pids) {
        const pid = Number.parseInt(pidStr, 10);
        if (!Number.isFinite(pid) || pid <= 0) continue;

        const commCheck = runCommand("ps", ["-p", String(pid), "-o", "comm="]);
        const comm = commCheck.stdout || "";

        if (comm.includes("Docker") || comm.includes("com.docker")) {
          continue;
        }

        if (verbose) {
          console.log(
            `[free-ports] Killing host process PID ${pid} (${comm || "unknown"}) on port ${port}...`,
          );
        }

        const children = runCommand("pgrep", ["-P", String(pid)]);
        if (children.success && children.stdout) {
          for (const cPid of children.stdout.split("\n").filter(Boolean)) {
            const childPid = Number.parseInt(cPid, 10);
            if (Number.isFinite(childPid) && childPid > 0) {
              try {
                process.kill(childPid, "SIGKILL");
              } catch {
                // Ignore exited child
              }
            }
          }
        }

        try {
          process.kill(-pid, "SIGKILL");
        } catch {
          // Not group leader
        }
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          // Already exited
        }
        killedAny = true;
      }

      if (!killedAny) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  await new Promise((resolve) => setTimeout(resolve, 200));

  if (verbose) {
    console.log("[free-ports] Port check and cleanup complete.");
  }
}

if (process.argv[1] && process.argv[1].endsWith("free-ports.mjs")) {
  const args = process.argv.slice(2);
  const stopAll = args.includes("--all");
  const cliPorts = args.map(Number).filter(Boolean);
  const ports = cliPorts.length > 0 ? cliPorts : BBHUB_PORTS;

  await freePorts(ports, {
    stopConflictingContainers: true,
    stopAllMatchingContainers: stopAll,
    excludeContainerPrefix: stopAll ? null : "bbhub-",
    verbose: true,
  });
}
