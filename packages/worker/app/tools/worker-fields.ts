import { z } from "zod";

import { unknownCopy } from "../lib/copies.ts";

/** A record a result names: its id and its name. */
export const idAndName = z.object({ id: z.string(), name: z.string() });

/**
 * The Account a Worker works for, as a Tool names it: `null` for an
 * Unallocated Worker, and "Unknown account" when Worker's Copy doesn't know
 * it, as the pages say.
 */
export function accountOf({
  accountId,
  account,
}: {
  accountId: string | null;
  account: { name: string } | null;
}) {
  return accountId
    ? { id: accountId, name: account?.name ?? unknownCopy.account }
    : null;
}
