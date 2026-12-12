import { platform } from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import type { WorkerLinks } from "../components/worker-identity";
import type { FoundWorker } from "../data/workers.server";

/**
 * Which of a Worker's header links the request's User may follow, from one
 * BatchCheck, accepting FGA's lag, as only a link hangs on it (a stale one
 * meets the target App's own gate):
 *
 * - the Account, into Account, with `can_view` on `account:<id>`;
 * - the Pay group, into Entities, with `can_view_legal_entities` on its
 *   Legal Entity's Account, which may not be the Worker's, or as an
 *   Administrator, who alone may open an Internal Legal Entity's (ADR 0062).
 *
 * Open in Worker needs no Check (ADR 0013). Throws a 503 when FGA doesn't
 * answer.
 */
export async function workerLinks(
  context: Readonly<RouterContextProvider>,
  worker: Pick<FoundWorker, "accountId" | "payGroup">,
): Promise<WorkerLinks> {
  const legalEntityAccount = worker.payGroup?.legalEntity?.accountId ?? null;
  const questions = [
    { object: platform, relation: "administrator" },
    ...(worker.accountId
      ? [{ object: `account:${worker.accountId}`, relation: "can_view" }]
      : []),
    ...(legalEntityAccount
      ? [
          {
            object: `account:${legalEntityAccount}`,
            relation: "can_view_legal_entities",
          },
        ]
      : []),
  ];
  const answers = await askFga(context, (asker) => asker.checkEach(questions));
  const [administrator, ...rest] = answers;
  const account = worker.accountId ? rest.shift()! : false;
  const legalEntities = legalEntityAccount ? rest.shift()! : false;
  return {
    account,
    payGroup: worker.payGroup !== null && (administrator || legalEntities),
  };
}
