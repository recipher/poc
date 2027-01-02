import { BuildingOffice2Icon } from "@heroicons/react/20/solid";
import { useBesideList } from "@poc/ui/lib/beside-list";
import { NothingChosen, NothingYet } from "@poc/ui/patterns/empty-state";
import { redirect } from "react-router";

import { approvalsDataContext } from "../data/approvals.server";
import { approvalAccountsOf } from "../lib/approval-access.server";
import { accountNoun } from "../lib/nouns";
import { sectionPaths } from "../lib/sections";

import type { Route } from "./+types/approvals-index";

/** With one Account there's nothing to choose. */
export async function loader({ context }: Route.LoaderArgs) {
  const [only, another] = await context
    .get(approvalsDataContext)
    .listAccounts(await approvalAccountsOf(context));
  if (only && !another) throw redirect(`${sectionPaths.approvals}/${only.id}`);
  return null;
}

export default function ApprovalsIndex() {
  return useBesideList() ? (
    <NothingChosen icon={BuildingOffice2Icon} noun={accountNoun} />
  ) : (
    <NothingYet icon={BuildingOffice2Icon} noun={accountNoun} />
  );
}
