import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { askFga } from "@poc/fga/react-router.server";
import { Button } from "@poc/ui/components/button";
import { useCallback, useState } from "react";
import { data, Link, useFetcher, useOutletContext } from "react-router";
import { z } from "zod";

import {
  ApprovalStepCard,
  TooFewPeople,
} from "../components/approval-step-card";
import { ApprovalWorkflowEditor } from "../components/approval-workflow-editor";
import { approvalsDataContext } from "../data/approvals.server";
import { policiesDataContext } from "../data/policies.server";
import { accountApproversOf } from "../lib/approval-access.server";
import { stepWarningOf, tooFewPeople } from "../lib/approval-warnings";
import {
  type SaveWorkflowFormResult,
  stepsText,
  type ApprovalWorkflowChange,
} from "../lib/approval-workflow";
import { shortDayText } from "../lib/days";
import { sectionPaths } from "../lib/sections";
import { notPermitted } from "../lib/sections.server";

import type { Route } from "./+types/approvals-account";
import type { ApprovalsOutlet } from "./approvals";

const relations = [
  "can_view_approval_workflow",
  "can_change_approval_workflow",
] as const;

export async function loader({ params, context }: Route.LoaderArgs) {
  const { accountId } = params;
  const may = await askFga(context, (asker) =>
    asker.can(`account:${accountId}`, relations),
  );
  if (!may.can_view_approval_workflow) throw data(null, { status: 404 });
  const approvals = context.get(approvalsDataContext);
  const found = await approvals.findWorkflow(accountId);
  if (!found) throw data(null, { status: 404 });
  const { archived } = found.account;
  const mayChange = may.can_change_approval_workflow && !archived;
  const changes = await approvals.workflowChanges(accountId);
  const named = new Set(
    [found.steps, ...changes.map(({ steps }) => steps ?? [])]
      .flat()
      .flatMap(({ typeIds }) => typeIds ?? []),
  );
  const [approvers, types] = await Promise.all([
    // Nobody asks an Archived Account's people for anything.
    archived ? null : accountApproversOf(context, accountId),
    named.size > 0 || mayChange
      ? context.get(policiesDataContext).listTypes()
      : [],
  ]);
  const inSteps = new Set(found.steps.flatMap(({ typeIds }) => typeIds ?? []));
  return {
    ...found,
    mayChange,
    changes,
    approvers,
    typeNames: Object.fromEntries(
      types.filter(({ id }) => named.has(id)).map(({ id, name }) => [id, name]),
    ),
    /** Those a step may name: an Archived one only where a step does already. */
    types: mayChange
      ? types
          .filter(({ id, archived }) => !archived || inSteps.has(id))
          .map(({ id, name }) => ({ id, name }))
      : [],
  };
}

const saving = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("save-steps"),
    version: z.coerce.number().int(),
    steps: z
      .string()
      .transform((text, context): unknown => {
        try {
          return JSON.parse(text);
        } catch {
          context.addIssue({ code: "custom", message: "Not JSON" });
          return z.NEVER;
        }
      })
      .pipe(
        z.array(
          z.object({
            approvers: z.array(z.object({ kind: z.string() })),
            typeIds: z.array(z.string()).optional(),
            atLeastDays: z.number().optional(),
          }),
        ),
      ),
  }),
  z.object({
    intent: z.literal("use-default"),
    version: z.coerce.number().int(),
  }),
]);

const refusals = {
  archived:
    "This Account is Archived, so nobody can change its steps until it’s restored.",
  changed:
    "Someone else changed these steps since you opened them. Reload this page to see their change, then make yours.",
} as const;

export async function action({ request, params, context }: Route.ActionArgs) {
  const { accountId } = params;
  const may = await askFga(context, (asker) =>
    asker.can(`account:${accountId}`, relations, { mutation: true }),
  );
  if (!may.can_view_approval_workflow) throw data(null, { status: 404 });
  if (!may.can_change_approval_workflow) notPermitted();
  const sent = saving.safeParse(Object.fromEntries(await request.formData()));
  if (!sent.success) throw data(null, { status: 400 });
  const { version } = sent.data;
  const result = await context.get(approvalsDataContext).saveWorkflow({
    accountId,
    steps: sent.data.intent === "save-steps" ? sent.data.steps : null,
    version,
  });
  if (result.ok) return { ok: true } satisfies SaveWorkflowFormResult;
  if (result.failure === "notFound") throw data(null, { status: 404 });
  if (result.failure === "invalid") throw data(null, { status: 400 });
  return data<SaveWorkflowFormResult>(
    { error: refusals[result.failure] },
    { status: 409 },
  );
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData ? `Approvals, ${loaderData.account.name}` : "Approvals",
    },
  ];
}

const didText: Record<ApprovalWorkflowChange["did"], string> = {
  setUp: "set up its own steps",
  changed: "changed the steps",
  wentBack: "went back to the default",
};

function History({
  changes,
  typeNames,
}: {
  changes: readonly ApprovalWorkflowChange[];
  typeNames: Readonly<Record<string, string>>;
}) {
  return (
    <aside aria-label="History" className="w-full lg:w-64 lg:shrink-0">
      <h3 className="mb-2 text-sm font-medium">History</h3>
      {changes.length === 0 ? (
        <p className="text-xs text-muted-foreground">No changes yet.</p>
      ) : (
        <ol className="flex flex-col gap-2 border-l pl-3 text-xs text-muted-foreground">
          {changes.map(({ id, by, on, did, steps }) => (
            <li key={id}>
              {by} {didText[did]}, {shortDayText(on)}
              {steps && `: ${stepsText(steps, typeNames)}`}
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}

function GoBackToDefault({ version }: { version: number }) {
  const fetcher = useFetcher<SaveWorkflowFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  return (
    <fetcher.Form method="post" className="contents">
      <input type="hidden" name="intent" value="use-default" />
      <input type="hidden" name="version" value={version} />
      <Button
        type="submit"
        variant="outline"
        disabled={fetcher.state !== "idle"}
      >
        Go back to the default
      </Button>
      {result && "error" in result && (
        <p
          role="alert"
          className="basis-full text-sm font-medium text-destructive"
        >
          {result.error}
        </p>
      )}
    </fetcher.Form>
  );
}

export default function ApprovalsAccount({ loaderData }: Route.ComponentProps) {
  return <ApprovalWorkflow key={loaderData.account.id} {...loaderData} />;
}

function ApprovalWorkflow({
  account,
  steps,
  own,
  version,
  mayChange,
  changes,
  approvers,
  typeNames,
  types,
}: Route.ComponentProps["loaderData"]) {
  const { several } = useOutletContext<ApprovalsOutlet>();
  const [editing, setEditing] = useState(false);
  const stopEditing = useCallback(() => setEditing(false), []);
  return (
    <article className="flex max-w-4xl flex-col gap-6 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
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
        {editing ? (
          <ApprovalWorkflowEditor
            accountName={account.name}
            steps={steps}
            version={version}
            approvers={approvers}
            types={types}
            onDone={stopEditing}
          />
        ) : (
          <>
            {approvers && tooFewPeople(steps, approvers) && <TooFewPeople />}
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
            {mayChange ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => setEditing(true)}>
                  {own ? "Change the steps" : "Set up your own steps"}
                </Button>
                {own && <GoBackToDefault version={version} />}
              </div>
            ) : (
              !account.archived && (
                <p className="text-sm text-muted-foreground">
                  The Account Owner, HR managers and Administrators can change
                  these.
                </p>
              )
            )}
          </>
        )}
      </div>
      <History changes={changes} typeNames={typeNames} />
    </article>
  );
}
