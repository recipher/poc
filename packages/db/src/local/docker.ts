import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { PORT } from "./constants.ts";

const run = promisify(execFile);

function compose(args: string[]) {
  // Resolved here, not on import: test files import this module through
  // `@poc/db/testing`, and under jsdom `import.meta.url` isn't a file URL.
  const composeFile = fileURLToPath(
    new URL("../../compose.yaml", import.meta.url),
  );
  return run("docker", ["compose", "-f", composeFile, ...args], {
    env: { ...process.env, POC_DB_PORT: String(PORT) },
  });
}

async function dockerRunning(): Promise<boolean> {
  try {
    await run("docker", ["info", "--format", "{{.ServerVersion}}"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts the container if it isn't running, and waits until Postgres
 * accepts connections. Fails at once if Docker isn't running.
 */
export async function up(): Promise<void> {
  if (!(await dockerRunning())) {
    throw new Error(
      "Docker isn't running, and the local Postgres needs it. Start Docker, then try again.",
    );
  }
  try {
    await compose(["up", "--detach", "--wait"]);
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr;
    throw new Error(
      `Couldn't start the local Postgres on port ${PORT}.${stderr ? `\n${stderr}` : ""}`,
      { cause: error },
    );
  }
}

/** Stops the container. `-v` also deletes its data. */
export async function down(args: string[] = []): Promise<void> {
  await compose(["down", ...args]);
}
