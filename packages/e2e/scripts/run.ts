/**
 * `npm run e2e`: the suite's setup, then Playwright with any arguments passed
 * after `--`, holding a lock that every checkout on this machine shares.
 *
 * Two runs at once would share one stub, one set of servers
 * (`reuseExistingServer`), one Novu and one OpenFGA, and fail each other, so
 * a second run stops at once and says whose run holds the lock.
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
  ["node", ["stub/certificate.ts"]],
  ["node", ["../inbox/novu/scripts.ts", "dev"]],
  ["node", ["../fga/src/local/scripts.ts", "dev"]],
  ["playwright", ["test", ...process.argv.slice(2)]],
];

for (const [command, args] of steps) {
  const { status, error } = spawnSync(command, args, { stdio: "inherit" });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}
