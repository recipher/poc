/**
 * `npm run e2e`: the suite's setup, then Playwright with any arguments passed
 * after `--`, holding the lock the platform's `npm run e2e` takes, which
 * every checkout on this machine shares: `poc-e2e.lock` in the OS's temp
 * directory, a directory holding `owner.json` (`{ pid, cwd, started }`).
 *
 * Files' suite has ports of its own, but it shares the local Postgres and
 * OpenFGA, and the machine, with the platform's and the other External
 * Apps': run together, they slow each other into timeouts. So a second run
 * stops at once and says whose run holds the lock. The lock is kept here
 * as the platform keeps it, not imported: Files runs no unvendored platform
 * code (ADR 0029).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const lock = join(tmpdir(), "poc-e2e.lock");
const owner = join(lock, "owner.json");

interface Owner {
  pid: number;
  cwd: string;
  started: string;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists, but belongs to someone else.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function holder(): Owner | undefined {
  try {
    return JSON.parse(readFileSync(owner, "utf8")) as Owner;
  } catch {
    return undefined;
  }
}

/** Takes the lock, clearing one left by a run that died; false if held. */
function acquire(): boolean {
  try {
    mkdirSync(lock);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const current = holder();
    // No owner yet: another run is between mkdir and writing it.
    if (!current || alive(current.pid)) return false;
    rmSync(lock, { recursive: true, force: true });
    return acquire();
  }
  const me: Owner = {
    pid: process.pid,
    cwd: process.cwd(),
    started: new Date().toISOString(),
  };
  writeFileSync(owner, JSON.stringify(me));
  return true;
}

function release() {
  if (holder()?.pid === process.pid) {
    rmSync(lock, { recursive: true, force: true });
  }
}

if (!acquire()) {
  const current = holder();
  console.error(
    current
      ? `e2e is already running from ${current.cwd} (pid ${current.pid}, since ${current.started}). Wait for it to finish.`
      : `e2e is already starting elsewhere. If it isn't, remove ${lock}.`,
  );
  process.exit(1);
}

process.on("exit", release);
// The child gets the same signal and exits first; then release and leave.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => process.exit(130));
}

const steps: [string, string[]][] = [
  ["tsx", ["e2e/certificate.ts"]],
  ["tsx", ["e2e/fga.ts"]],
  ["tsx", ["e2e/storage.ts"]],
  ["playwright", ["test", ...process.argv.slice(2)]],
];

for (const [command, args] of steps) {
  const { status, error } = spawnSync(command, args, { stdio: "inherit" });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}
