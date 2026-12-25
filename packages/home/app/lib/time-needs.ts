import type { Sections } from "../data/sections.server";

/** What Home needs of Time for a User's sections, and so what it asks for. */
export interface TimeNeeds {
  /** The id of their own Worker, in use; or `null`, to ask nothing of one. */
  worker: string | null;
  /**
   * The Accounts whose Workers they manage: the ids of all of them, and of
   * the one Home is narrowed to, if it is. `null`, to ask nothing of any.
   */
  managed: { account: string | null; accounts: readonly string[] } | null;
}

/**
 * What `sections` need of Time: something only for a Worker in use or an
 * Account whose Workers the User sees, so nothing for a Payroll manager
 * alone, or a section FGA didn't answer for.
 */
export function timeNeeds({ accounts, worker }: Sections): TimeNeeds {
  const managed = accounts === "unavailable" ? null : accounts;
  return {
    worker:
      worker && worker !== "unavailable" && !worker.archived ? worker.id : null,
    managed: managed?.hats.workforce.length
      ? {
          account: managed.scoped?.id ?? null,
          accounts: managed.hats.workforce,
        }
      : null,
  };
}

/** What `needs` has that Time wasn't asked for when `asked` was, by part. */
export function unasked(needs: TimeNeeds, asked: TimeNeeds) {
  return {
    worker: needs.worker !== null && needs.worker !== asked.worker,
    managed:
      needs.managed !== null &&
      !(
        asked.managed !== null &&
        needs.managed.account === asked.managed.account &&
        sameIds(needs.managed.accounts, asked.managed.accounts)
      ),
  };
}

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));
