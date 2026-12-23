// Who may follow a Pay group into Entities (ADR 0062): the one rule a
// Worker's pages and its Tools link a Pay group and its Legal Entity by.
import { type Asker, canViewLegalEntities, platform } from "@poc/fga";

/**
 * Which of `accountIds`, each a Legal Entity's Account or `null` for an
 * Internal one, `asker`'s User may open the Legal Entities of in Entities,
 * so a Pay group links there only for them (ADR 0062): every one for an
 * Administrator, else those of the Accounts they hold
 * `can_view_legal_entities` on, never an Internal one. It accepts FGA's
 * lag, as only a link hangs on it. Throws `FgaUnavailable` when FGA doesn't
 * answer.
 */
export async function legalEntitiesViewableBy(
  asker: Asker,
  accountIds: readonly (string | null)[],
): Promise<(string | null)[]> {
  if (accountIds.length === 0) return [];
  if (await asker.check(platform, "administrator")) return [...accountIds];
  const ids = [
    ...new Set(accountIds.filter((id): id is string => id !== null)),
  ];
  if (ids.length === 0) return [];
  const answers = await asker.checkEach(
    ids.map((id) => ({
      object: `account:${id}`,
      relation: canViewLegalEntities,
    })),
  );
  return ids.filter((_, i) => answers[i]);
}

/**
 * Whether `asker`'s User may open the Worker's Pay group's Legal Entity in
 * Entities (`legalEntitiesViewableBy`), so its page and `get_worker` link
 * it: false for a Worker with none, or one the Copy doesn't know.
 */
export async function payGroupViewableBy(
  asker: Asker,
  worker: {
    payGroup: { legalEntity: { accountId: string | null } | null } | null;
  },
): Promise<boolean> {
  if (!worker.payGroup) return false;
  const accountId = worker.payGroup.legalEntity?.accountId ?? null;
  return (await legalEntitiesViewableBy(asker, [accountId])).length > 0;
}
