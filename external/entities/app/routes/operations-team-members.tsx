import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { data, redirect } from "react-router";

import { AddMemberForm } from "../components/add-member-form";
import { RemoveMember } from "../components/remove-member";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { memberInput } from "../data/member-input.server";
import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { memberFields, memberRefusals } from "../lib/members";
import { operationsTeamOf } from "../lib/operations-team.server";
import { operationsTeamsPath } from "../lib/operations-team-search";
import {
  coveredNoun,
  operatesLegalEntities,
  type OperationsTeam,
} from "../lib/operations-teams";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/operations-team-members";

export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const [operationsTeam, members] = await Promise.all([
    operationsTeamOf(context, params.id),
    context.get(entitiesDataContext).listOperationsTeamMembers(params.id),
  ]);
  return { operationsTeam, members };
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const typed = form.get("email");
  const values = { email: typeof typed === "string" ? typed : "" };
  const entities = context.get(entitiesDataContext);
  const page = `${operationsTeamsPath}/${params.id}/members${url.search}`;

  if (intent === "remove") {
    const removed = await entities.removeOperationsTeamMember(
      params.id,
      values.email,
    );
    if (!removed.ok && removed.failure === "notFound") {
      throw data(null, { status: 404 });
    }
    return redirect(page);
  }
  if (intent !== "add") throw data(null, { status: 400 });

  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });
  const parsed = memberInput.safeParse(values);
  if (!parsed.success) return invalid(fieldErrors(parsed.error, memberFields));
  const added = await entities.addOperationsTeamMember(
    params.id,
    parsed.data.email,
  );
  if (added.ok) return redirect(page);
  switch (added.failure) {
    case "notFound":
      throw data(null, { status: 404 });
    case "archived":
      return { refused: "the Operations team is Archived now", page };
    case "otherDomain":
      return invalid({ email: memberRefusals.otherDomain(added.domains) });
    case "alreadyMember":
      return invalid({ email: memberRefusals.alreadyMember });
  }
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, "email");
  if (written && "refused" in written) {
    return leaveUnsaved(
      `Couldn’t add ${String(form.get("email"))}: ${written.refused}`,
      written.page,
    );
  }
  return written;
}

function aboutMembers({ kind, archived }: OperationsTeam) {
  if (!operatesLegalEntities(kind)) {
    if (archived) return "This team is Archived: nobody can be added.";
    const covered = coveredNoun(kind);
    return (
      covered && `Members can see and change the ${covered} this team covers.`
    );
  }
  return archived
    ? "This team is Archived: its members keep its files and the Legal Entities it operates, and nobody can be added."
    : "Members manage the Legal Entities this team operates, and their Pay runs in Track, and exchange its files in Files. An Administrator who isn’t a member can’t open the files.";
}

function removalOf({ kind, name, archived }: OperationsTeam) {
  const covered = coveredNoun(kind);
  const loses = operatesLegalEntities(kind)
    ? `They can no longer open ${name}’s files, or manage the Legal Entities it operates.`
    : covered && !archived
      ? `They can no longer see the ${covered} ${name} covers, unless another team covers them.`
      : `They’re no longer a member of ${name}.`;
  return `${loses} ${archived ? "It’s Archived, so you can’t add them again." : "You can add them again."}`;
}

export default function OperationsTeamMembers({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { operationsTeam, members } = loaderData;
  useLeaveUnsaved();
  const about = aboutMembers(operationsTeam);

  return (
    <div className="flex flex-col gap-4">
      {about && <p className="text-sm text-muted-foreground">{about}</p>}
      {!operationsTeam.archived && (
        <AddMemberForm
          // Each change to the members starts it again, empty.
          key={JSON.stringify(members)}
          invalid={invalidIn(actionData)}
        />
      )}
      {members.length === 0 ? (
        <Alert role="note" className="border-0 bg-transparent px-0">
          <InformationCircleIcon aria-hidden className="size-4" />
          <AlertTitle>This Operations team has no members yet.</AlertTitle>
        </Alert>
      ) : (
        <ul aria-label="Members" className="flex max-w-md flex-col divide-y">
          {members.map(({ email }) => (
            <li
              key={email}
              className="flex items-center justify-between gap-4 py-2"
            >
              <span className="text-sm break-all">{email}</span>
              <RemoveMember
                email={email}
                consequence={removalOf(operationsTeam)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
