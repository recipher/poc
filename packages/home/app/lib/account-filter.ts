import type { ManagedAccounts } from "../data/sections.server";

/** The most Accounts the switcher has a tab each for. */
const mostTabs = 8;

/** Whether Home lets its User choose one of `active`, their Accounts. */
export const offersChoice = ({ length }: ManagedAccounts["active"]) =>
  length > 1 && length <= mostTabs;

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

/** What Time's Team takes in place of an Account's id for the Unallocated. */
export const unallocated = "unallocated";

/** The same, for every Account the User manages. */
export const yourAccounts = "yours";

/**
 * `accountFilter` for Time's Team. An HR team member's list there holds more
 * than their Accounts' Workers, so for one who `covers` any it's narrowed to
 * all their Accounts, or to their only one, even so.
 */
export const teamAccountFilter = (
  accounts: ManagedAccounts,
  covers: boolean,
): string | null =>
  covers ? (accounts.scoped?.id ?? yourAccounts) : accountFilter(accounts);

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

/** Team's Requests, "Waiting for you" first: what "Leave to decide" counts. */
export const requestsInTeam = (account: string | null) =>
  ofAccount("/team?list=requests", account);

/**
 * Team's Requests narrowed to those Home counts for an HR team member: the
 * Unallocated's, and those at a step that names the HR team alone.
 */
export const hrTeamRequests = "/team?list=requests&hr=1";

/**
 * A Worker's Time off in Team, whose list beside them is narrowed only for
 * `yourAccounts`. One Account isn't carried, on purpose: with one chosen, a
 * link to a Worker opens them beside Team's whole list (ADR 0108).
 */
export const workerInTeam = (workerId: string, account: string | null) =>
  ofAccount(
    `/team/${workerId}/time-off`,
    account === yourAccounts ? account : null,
  );

export function ofAccount(
  path: string,
  account: string | null,
  name = "account",
): string {
  if (account === null) return path;
  return `${path}${path.includes("?") ? "&" : "?"}${name}=${account}`;
}
