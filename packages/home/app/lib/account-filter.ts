import type { ManagedAccounts } from "../data/sections.server";

/**
 * The Account to narrow another App's list to, so it shows what Home does:
 * the one Home is narrowed to. `null` for none, for a User with only one
 * Account too, whose lists hold nothing else. A filter would hide its
 * Employer of record's, which Track and Entities count as no Account's.
 */
export const accountFilter = ({
  active,
  archived,
  scoped,
}: ManagedAccounts): string | null =>
  scoped && active.length + archived.length > 1 ? scoped.id : null;
