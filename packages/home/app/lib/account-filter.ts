import type { ManagedAccounts } from "../data/sections.server";

/**
 * The Account to narrow another App's list to, so it shows what Home does:
 * the one Home is narrowed to. `null` for none, for a User with only one
 * Account too, whose lists hold nothing else.
 */
export const accountFilter = ({
  active,
  archived,
  scoped,
}: ManagedAccounts): string | null =>
  scoped && active.length + archived.length > 1 ? scoped.id : null;

/**
 * The one Account chosen on Home of several, or `null` for them all. Unlike
 * `accountFilter`, `null` for someone whose others are all Archived, who had
 * no choice to make: what waits for those still counts.
 */
export const chosenAccount = ({
  active,
  scoped,
}: ManagedAccounts): string | null =>
  scoped && active.length > 1 ? scoped.id : null;

/**
 * `path`, a list in another App, narrowed to `account` when there is one, by
 * the filter `name` as that App has it in its address.
 */
export function ofAccount(
  path: string,
  account: string | null,
  name = "account",
): string {
  if (account === null) return path;
  return `${path}${path.includes("?") ? "&" : "?"}${name}=${account}`;
}
