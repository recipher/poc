import { shellPath } from "@poc/frame/shell";
import { z } from "zod";

/**
 * A record's id as a Tool takes one: never a name, which has spaces and
 * which FGA would refuse to be asked about.
 */
export const recordId = z
  .string()
  .trim()
  .regex(/^[\w-]{1,64}$/, "Not an id: ids have no spaces.");

/** A Worker's page in the Shell, for a User who may view the Worker. */
export function workerLink(id: string): string {
  return shellPath("worker", {
    path: `/workers/${id}`,
    search: "",
    hash: "",
  });
}

/** An Account's page in the Shell, for a User who may view the Account. */
export function accountLink(id: string): string {
  return shellPath("account", {
    path: `/accounts/${id}`,
    search: "",
    hash: "",
  });
}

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
    ? { id: accountId, name: account?.name ?? "Unknown account" }
    : null;
}
