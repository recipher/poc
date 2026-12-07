// Infra helpers for the platform's SST app and each External App's: which
// package may do what with the sign-out and Impersonation records (#225), and
// `POC_IMPERSONATE` for a package's environment (ADR 0015). Free of SST's
// globals, so an External App can use it, and its test can import it.

import fs from "node:fs";
import path from "node:path";
import util from "node:util";

/** The DynamoDB records keyed by Auth0's `sid` that every package reads. */
export type RecordName = "SignOutRecord" | "ImpersonationRecord";

/** What every package may do with each record: check a `sid`. */
export const readActions = ["dynamodb:GetItem"];

/**
 * The DynamoDB actions a package, named by its slug, may take on each record.
 * Every package reads both, on every request. Only the Shell changes them: it
 * records sign-outs (ADR 0005), and starts and ends Impersonations (ADR 0015).
 * Every App, Platform or External, only reads them.
 *
 * An Isolated App signs itself out and starts Impersonations too (ADRs 0006
 * and 0015), but only on a dev server, which runs with the developer's own
 * AWS credentials, so no deployed grant applies to it. Granting an App writes
 * would only let it change records the Shell owns.
 */
export function recordActions(name: string): Record<RecordName, string[]> {
  if (name !== "shell") {
    return { SignOutRecord: readActions, ImpersonationRecord: readActions };
  }
  return {
    SignOutRecord: [...readActions, "dynamodb:PutItem"],
    ImpersonationRecord: [
      ...readActions,
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
    ],
  };
}

/** The actions a package may take on a record beyond reading it. */
export function writeActions(name: string, record: RecordName) {
  return recordActions(name)[record].filter(
    (action) => !readActions.includes(action),
  );
}

/**
 * `POC_IMPERSONATE`, the Users an Administrator may impersonate (ADR 0015),
 * for a package's environment, under `sst dev` only: pass `dev: $dev`
 * (`$cli.command` isn't "dev" there). Each package honours it only on a dev
 * server. From the developer's own environment, else the `.env` in `root`
 * (pass `$cli.paths.root`): `sst dev` doesn't load `.env` into the config's
 * environment, though `sst shell` (each App's `dev:isolated`) does.
 */
export function impersonationEnvironment({
  dev,
  root,
}: {
  dev: boolean;
  root: string;
}): { POC_IMPERSONATE?: string } {
  const emails = dev
    ? (process.env.POC_IMPERSONATE ?? dotEnv(root).POC_IMPERSONATE)
    : undefined;
  return emails ? { POC_IMPERSONATE: emails } : {};
}

function dotEnv(root: string): Record<string, string | undefined> {
  const file = path.join(root, ".env");
  return fs.existsSync(file)
    ? util.parseEnv(fs.readFileSync(file, "utf8"))
    : {};
}
