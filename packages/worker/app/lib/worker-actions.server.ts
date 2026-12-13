import { type AskOptions, platform } from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

/**
 * What a Worker's page and its edit form offer, asked together with
 * `can_view` in one BatchCheck (`@poc/fga/react-router.server`'s
 * `recordActions` on `worker:<id>`): Edit, changing the email, moving it to
 * another Account, and Archive or Restore.
 */
export const workerPageActions = [
  "can_edit",
  "can_change_email",
  "can_change_account",
  "can_archive",
] as const;

/**
 * What a Worker's edit form asks besides `workerPageActions`: whether the
 * User is the Worker themself, its `owner`, for `datesEditable`.
 */
export const workerEditActions = [...workerPageActions, "owner"] as const;

/**
 * Whether the User may change a Worker's Start date and Leaving date, from
 * what FGA answered on the Worker: their Account's Owner or an
 * Administrator, the two `can_change_account` gives, not a Workforce
 * manager, and never the Worker themself, though they're their Account's
 * Owner too, as both dates decide their Entitlement in Time.
 */
export function datesEditable(may: {
  can_change_account: boolean;
  owner: boolean;
}): boolean {
  return may.can_change_account && !may.owner;
}

/**
 * Whether the request's User may add a Worker to the Account `id`, or move
 * one to it: `can_add_worker`, asked with `HIGHER_CONSISTENCY`, as only an
 * action asks it. Throws a 503 when FGA doesn't answer.
 */
export function mayAddWorkerTo(
  context: Readonly<RouterContextProvider>,
  id: string,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check(`account:${id}`, "can_add_worker", { mutation: true }),
  );
}

/**
 * Whether the request's User is an Administrator, who alone may leave a
 * Worker with no Account. Pass `{ mutation: true }` from an action. Throws a
 * 503 when FGA doesn't answer.
 */
export function isAdministrator(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check(platform, "administrator", options),
  );
}

/**
 * The Accounts of `ids` the request's User may view, so a Worker's Account
 * links to its page only for them. It accepts FGA's lag, as only a link
 * hangs on it. Throws a 503 when FGA doesn't answer.
 */
export async function viewableAccounts(
  context: Readonly<RouterContextProvider>,
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const answers = await askFga(context, (asker) =>
    asker.checkEach(
      ids.map((id) => ({ object: `account:${id}`, relation: "can_view" })),
    ),
  );
  return ids.filter((_, i) => answers[i]);
}

/**
 * Which of `accountIds`, each a Legal Entity's Account or `null` for an
 * Internal one, the request's User may open the Legal Entities of in
 * Entities, so a Pay group links there only for them (ADR 0062): every one
 * for an Administrator, else those of the Accounts they hold
 * `can_view_legal_entities` on, never an Internal one. It accepts FGA's
 * lag, as only a link hangs on it. Throws a 503 when FGA doesn't answer.
 */
export async function legalEntitiesViewable(
  context: Readonly<RouterContextProvider>,
  accountIds: readonly (string | null)[],
): Promise<(string | null)[]> {
  if (accountIds.length === 0) return [];
  if (await isAdministrator(context)) return [...accountIds];
  const ids = [
    ...new Set(accountIds.filter((id): id is string => id !== null)),
  ];
  if (ids.length === 0) return [];
  const answers = await askFga(context, (asker) =>
    asker.checkEach(
      ids.map((id) => ({
        object: `account:${id}`,
        relation: "can_view_legal_entities",
      })),
    ),
  );
  return ids.filter((_, i) => answers[i]);
}

/**
 * Whether the request's User may open the Worker's Pay group's Legal Entity
 * in Entities (`legalEntitiesViewable`), so its page links it: false for a
 * Worker with none, or one the Copy doesn't know.
 */
export async function workerPayGroupViewable(
  context: Readonly<RouterContextProvider>,
  worker: {
    payGroup: { legalEntity: { accountId: string | null } | null } | null;
  },
): Promise<boolean> {
  if (!worker.payGroup) return false;
  const accountId = worker.payGroup.legalEntity?.accountId ?? null;
  return (await legalEntitiesViewable(context, [accountId])).length > 0;
}

/**
 * Whether the request's User may view the Account the Worker works for, so
 * its page links it: false for a Worker with none.
 */
export async function workerAccountViewable(
  context: Readonly<RouterContextProvider>,
  worker: { accountId: string | null },
): Promise<boolean> {
  return worker.accountId
    ? (await viewableAccounts(context, [worker.accountId])).length > 0
    : false;
}
