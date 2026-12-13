import { platform, type Question } from "@poc/fga";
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
  const allowed = await checkByName(context, {
    administrator: { object: platform, relation: "administrator" },
    account: worker.accountId
      ? { object: `account:${worker.accountId}`, relation: "can_view" }
      : null,
    legalEntities: legalEntityAccount
      ? {
          object: `account:${legalEntityAccount}`,
          relation: "can_view_legal_entities",
        }
      : null,
  });
  return {
    account: allowed.account,
    payGroup:
      worker.payGroup !== null &&
      (allowed.administrator || allowed.legalEntities),
  };
}

/**
 * Asks each of `questions` in one BatchCheck (`checkEach`), answering each by
 * its name, so the answers can't be read against the wrong question. A
 * question that's `null` isn't asked, and answers `false`.
 */
async function checkByName<N extends string>(
  context: Readonly<RouterContextProvider>,
  questions: Record<N, Question | null>,
): Promise<Record<N, boolean>> {
  const asked = (Object.entries(questions) as [N, Question | null][]).flatMap(
    ([name, question]) => (question ? [{ name, question }] : []),
  );
  const answers = await askFga(context, (asker) =>
    asker.checkEach(asked.map(({ question }) => question)),
  );
  const allowed = Object.fromEntries(
    Object.keys(questions).map((name) => [name, false]),
  ) as Record<N, boolean>;
  asked.forEach(({ name }, i) => {
    allowed[name] = answers[i] ?? false;
  });
  return allowed;
}
