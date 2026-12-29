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
import { coveredBy, type OperationsTeam } from "../lib/operations-teams";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/operations-team-members";

/** The Operations team and its members: Not found for an unknown id. */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const [operationsTeam, members] = await Promise.all([
    operationsTeamOf(context, params.id),
    context.get(entitiesDataContext).listOperationsTeamMembers(params.id),
  ]);
  return { operationsTeam, members };
}

/**
 * Adds a member or removes one, as the form's `intent` says, then shows the
 * members again, keeping the list's search. An email that's refused comes
 * back with its error and what was typed. A team Archived since the form
 * opened adds nobody, which the `clientAction` says. Someone no longer a
 * member is left alone.
 */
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
      return { refused: "the operations team is archived now", page };
    case "otherDomain":
      return invalid({ email: memberRefusals.otherDomain(added.domains) });
    case "alreadyMember":
      return invalid({ email: memberRefusals.alreadyMember });
  }
}

/**
 * Says who it added or removed once it's done, or keeps the page as it was,
 * with an error toast, if it fails. A team Archived since says so, and shows
 * the page as it is now.
 */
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

/** What the tab says of the team's members, by its Team kind, if anything. */
function aboutMembers({ kind, archived }: OperationsTeam) {
  if (kind !== "payroll") {
    if (archived) return "This team is archived: nobody can be added.";
    const covered = coveredBy(kind);
    return (
      covered && `Members can see and change the ${covered} this team covers.`
    );
  }
  return archived
    ? "This team is archived: its members keep the files it has, and nobody can be added."
    : "Members exchange this team’s files in Files, and gain nothing in Entities. An administrator who isn’t a member can’t open them.";
}

/** What removing a member of the team does, as its dialog says it. */
function removalOf({ kind, name, archived }: OperationsTeam) {
  const covered = coveredBy(kind);
  const loses =
    kind === "payroll"
      ? `They can no longer open ${name}’s files.`
      : covered && !archived
        ? `They can no longer see the ${covered} ${name} covers, unless another team covers them.`
        : `They’re no longer a member of ${name}.`;
  return `${loses} ${archived ? "It’s archived, so you can’t add them again." : "You can add them again."}`;
}

/**
 * The Operations team's Members tab: who's in it, which for a Payroll team
 * is who exchanges its files in the Files App (ADR 0109), by email, each with Remove, below the form to add one,
 * which an Archived team hasn't: its members stay, and can be removed.
 */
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
          <AlertTitle>This operations team has no members yet.</AlertTitle>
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
