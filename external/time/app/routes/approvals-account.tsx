import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { askFga } from "@poc/fga/react-router.server";
import { data, Link, useOutletContext } from "react-router";

import {
  ApprovalStepCard,
  ApprovalWarning,
} from "../components/approval-step-card";
import { approvalsDataContext } from "../data/approvals.server";
import { policiesDataContext } from "../data/policies.server";
import { accountApproversOf } from "../lib/approval-access.server";
import { stepWarningOf, tooFewPeople } from "../lib/approval-warnings";
import { sectionPaths } from "../lib/sections";

import type { Route } from "./+types/approvals-account";
import type { ApprovalsOutlet } from "./approvals";

export async function loader({ params, context }: Route.LoaderArgs) {
  const { accountId } = params;
  const sees = await askFga(context, (asker) =>
    asker.check(`account:${accountId}`, "can_view_approval_workflow"),
  );
  if (!sees) throw data(null, { status: 404 });
  const found = await context.get(approvalsDataContext).findWorkflow(accountId);
  if (!found) throw data(null, { status: 404 });
  const named = found.steps.flatMap(({ typeIds }) => typeIds ?? []);
  const [approvers, types] = await Promise.all([
    // Nobody asks an Archived Account's people for anything.
    found.account.archived ? null : accountApproversOf(context, accountId),
    named.length > 0 ? context.get(policiesDataContext).listTypes() : [],
  ]);
  return {
    ...found,
    approvers,
    typeNames: Object.fromEntries(
      types
        .filter(({ id }) => named.includes(id))
        .map(({ id, name }) => [id, name]),
    ),
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData ? `Approvals, ${loaderData.account.name}` : "Approvals",
    },
  ];
}

export default function ApprovalsAccount({ loaderData }: Route.ComponentProps) {
  const { account, steps, own, approvers, typeNames } = loaderData;
  const { several } = useOutletContext<ApprovalsOutlet>();
  return (
    <article className="flex max-w-2xl flex-col gap-4">
      <div className="flex items-start gap-1">
        {several && (
          <Link
            to={sectionPaths.approvals}
            aria-label="Back to Approvals"
            className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted md:hidden"
          >
            <ArrowLeftIcon aria-hidden className="size-5" />
          </Link>
        )}
        <div>
          <h2 className="text-lg font-semibold">Who approves requests</h2>
          <p className="text-sm text-muted-foreground">
            {account.archived
              ? `${account.name} is Archived, so its Workers follow the default: one approval, from any of these.${own ? " Its own steps apply again if it’s restored." : ""}`
              : own
                ? `${account.name} has its own steps. Each request passes them in order.`
                : `${account.name} follows the default: one approval, from any of these.`}
          </p>
        </div>
      </div>
      {approvers && tooFewPeople(steps, approvers) && (
        <ApprovalWarning>
          Nobody may approve two steps of one request, and there are too few
          people here for these. Some requests will wait for an Administrator.
        </ApprovalWarning>
      )}
      <ol aria-label="Approval steps" className="flex flex-col gap-3">
        {steps.map((step, index) => (
          <ApprovalStepCard
            key={index}
            step={step}
            number={index + 1}
            typeNames={typeNames}
            warning={
              approvers
                ? stepWarningOf(step, approvers, account.name)
                : undefined
            }
          />
        ))}
      </ol>
    </article>
  );
}
