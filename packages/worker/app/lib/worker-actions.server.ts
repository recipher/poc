import { type AskOptions, platform } from "@poc/fga";
import { askFga, recordActions } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

/**
 * What a Worker's page and its edit form offer, asked together, in one
 * BatchCheck with `can_view`: Edit, changing the email, moving it to
 * another Account, and Archive or Restore.
 */
export const workerPageActions = [
  "can_edit",
  "can_change_email",
  "can_change_account",
  "can_archive",
] as const;

type WorkerAction = (typeof workerPageActions)[number];

/**
 * What the request's User may do with the Worker `id`, by relation. Throws
 * Not found for a Worker they may not view, Archived or not, and a 503 when
 * FGA doesn't answer. An action passes `{ mutation: true }`.
 */
export function workerActions<R extends WorkerAction>(
  context: Readonly<RouterContextProvider>,
  id: string,
  relations: readonly R[],
  options?: AskOptions,
): Promise<Record<R, boolean>> {
  return recordActions(context, `worker:${id}`, relations, options);
}

/**
 * Throws Not found unless the request's User may view the Worker `id`: a
 * tab's loader checks the Worker itself, as a tab's data can be asked for
 * without the page's (`?_routes=`).
 */
export async function viewableWorker(
  context: Readonly<RouterContextProvider>,
  id: string,
): Promise<void> {
  await workerActions(context, id, []);
}

/**
 * Whether the request's User may add Workers: `can_create` on `app:worker`.
 * Throws a 503 when FGA doesn't answer.
 */
export function mayCreateWorkers(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check("app:worker", "can_create", options),
  );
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
