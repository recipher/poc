// Which package may do what with the sign-out and Impersonation records
// (#225), which `auth.ts` turns into each package's links. Free of SST's
// globals, so its test can import it.

import type { Package } from "./domain";

/** The DynamoDB records keyed by Auth0's `sid` that every package reads. */
export type RecordName = "SignOutRecord" | "ImpersonationRecord";

/** What every package may do with each record: check a `sid`. */
export const readActions = ["dynamodb:GetItem"];

/**
 * The DynamoDB actions a package may take on each record. Every package reads
 * both, on every request. Only the Shell changes them: it records sign-outs
 * (ADR 0005), and starts and ends Impersonations (ADR 0015).
 *
 * An Isolated App signs itself out and starts Impersonations too (ADRs 0006
 * and 0015), but only on a dev server, which runs with the developer's own
 * AWS credentials, so no deployed grant applies to it. Granting an App writes
 * would only let it change records the Shell owns.
 */
export function recordActions(name: Package): Record<RecordName, string[]> {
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
export function writeActions(name: Package, record: RecordName) {
  return recordActions(name)[record].filter(
    (action) => !readActions.includes(action),
  );
}
