import type { Sections } from "../data/sections.server";

export interface TimeNeeds {
  worker: string | null;
  managed: { account: string | null; accounts: readonly string[] } | null;
}

export function timeNeeds({
  accounts,
  worker,
}: Pick<Sections, "accounts" | "worker">): TimeNeeds {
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
