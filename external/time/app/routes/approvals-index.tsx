import { UsersIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/components/empty-state";
import { redirect, useOutletContext } from "react-router";

import { approvalsDataContext } from "../data/approvals.server";
import { approvalAccountsOf } from "../lib/approval-access.server";
import { sectionPaths } from "../lib/sections";

import type { Route } from "./+types/approvals-index";
import type { ApprovalsOutlet } from "./approvals";

/** With one Account there's nothing to choose. */
export async function loader({ context }: Route.LoaderArgs) {
  const [only, another] = await context
    .get(approvalsDataContext)
    .listAccounts(await approvalAccountsOf(context));
  if (only && !another) throw redirect(`${sectionPaths.approvals}/${only.id}`);
  return null;
}

export default function ApprovalsIndex() {
  const { several } = useOutletContext<ApprovalsOutlet>();
  return (
    <EmptyState icon={UsersIcon} className={several ? "max-md:hidden" : ""}>
      {several
        ? "Choose an account to see who approves its workers’ requests."
        : "No accounts yet."}
    </EmptyState>
  );
}
