import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { recordActions } from "@poc/fga/react-router.server";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { data, redirect } from "react-router";

import {
  AddMemberForm,
  MemberControls,
  RoleBadges,
} from "../components/member-forms";
import { accountDataContext } from "../data/accounts.server";
import { memberRefusals } from "../lib/account-checks";
import {
  invalid,
  readMember,
  readMemberRoles,
} from "../lib/account-form.server";
import { accountPath } from "../lib/account-path";
import { invalidIn, toastUnexpectedFailure } from "../lib/submission-toast";
import { useNotesAdded } from "../lib/use-notes-added";

import type { Route } from "./+types/account-members";

/**
 * The Account's members, and whether the User may manage them: with
 * `can_manage_members`, unless it's Archived. Not found if they may not
 * view it.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const { can_manage_members } = await recordActions(
    context,
    `account:${params.id}`,
    ["can_manage_members"],
  );
  const accounts = context.get(accountDataContext);
  const account = await accounts.findAccount(params.id);
  if (!account) throw data(null, { status: 404 });
  return {
    members: await accounts.listMembers(params.id),
    name: account.name,
    mayManage: can_manage_members && !account.archived,
  };
}

/**
 * Adds an Account member, changes one's roles or removes one, as the form's
 * `intent` says, if FGA, asked with `HIGHER_CONSISTENCY`, says the User may
 * manage the Account's members, then shows its members again. An email
 * the Account refuses is a 400 with its error and what was typed; an
 * Account Archived since the form opened changes nothing. Someone no
 * longer a member is left alone.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const { can_manage_members } = await recordActions(
    context,
    `account:${params.id}`,
    ["can_manage_members"],
    { mutation: true },
  );
  if (!can_manage_members) throw data(null, { status: 403 });

  // A clone, as the reader still has to read the body.
  const intent = (await request.clone().formData()).get("intent");
  const accounts = context.get(accountDataContext);
  const back = redirect(accountPath(request, params.id, "/members"));

  if (intent === "add") {
    const submitted = await readMember(request);
    if (!submitted.ok) return submitted.response;
    const added = await accounts.addMember(params.id, submitted.input);
    if (added.ok) return back;
    switch (added.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "archived":
        return archivedSince(params.id);
      case "otherDomain": {
        const account = await accounts.findAccount(params.id);
        const owner = account?.ownerEmail.trim().toLowerCase() ?? "";
        const domain = owner.slice(owner.lastIndexOf("@") + 1);
        return refused(memberRefusals.otherDomain(domain));
      }
      default:
        return refused(memberRefusals[added.failure]);
    }

    function refused(error: string) {
      const values = {
        email: submitted.ok ? submitted.input.email : "",
        roles: submitted.ok ? submitted.input.roles.join(",") : "",
      };
      return invalid({ email: error }, values);
    }
  }

  if (intent === "roles" || intent === "remove") {
    const submitted = await readMemberRoles(request);
    if (!submitted.ok) throw data(null, { status: 400 });
    const { email } = submitted.input;
    const changed =
      intent === "remove"
        ? await accounts.removeMember(params.id, email)
        : await accounts.changeMemberRoles(params.id, submitted.input);
    if (changed.ok) return back;
    if (changed.failure === "notFound") throw data(null, { status: 404 });
    if (changed.failure === "archived") return archivedSince(params.id);
    // Removed by someone else since the page loaded: it shows them gone.
    return back;
  }

  throw data(null, { status: 400 });

  /** What the page gets for an Account Archived since it loaded. */
  async function archivedSince(id: string) {
    const account = await accounts.findAccount(id);
    if (!account) throw data(null, { status: 404 });
    return { archived: account.name };
  }
}

/**
 * Says what changed once it's done, or keeps the page as it was, with an
 * error toast, if it fails unexpectedly. A change to an Account Archived
 * since the form opened is refused with an error toast, and the page
 * reloads, read-only.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  // A clone, as the server action still has to read the body.
  const form = await request.clone().formData();
  const intent = form.get("intent");
  const name = form.get("name");
  const email = form.get("email");
  const said = {
    add: { failed: `Couldn’t add ${email} to ${name}`, done: `Added ${email}` },
    roles: {
      failed: `Couldn’t change ${email}’s roles`,
      done: `Saved ${email}’s roles`,
    },
    remove: { failed: `Couldn’t remove ${email}`, done: `Removed ${email}` },
  }[intent === "add" || intent === "roles" ? intent : "remove"];
  const done = () => toastSuccess(said.done);
  const result = await toastUnexpectedFailure(async () => {
    try {
      const result = await serverAction();
      if (result instanceof Response && result.status < 400) done();
      return result;
    } catch (error) {
      if (error instanceof Response && error.status < 400) done();
      throw error;
    }
  }, said.failed);
  if (result && typeof result === "object" && "archived" in result) {
    toastError(`${said.failed}: it was archived by someone else`);
  }
  return result;
}

/**
 * The Account's Members tab, at the Account's address plus `/members`: its
 * Account members, by email, with their roles. A User who may manage them
 * gets the form to add one above the list, and each one's roles to change,
 * or Remove. Its section keeps `id="members"`, so `#members` opens it.
 */
export default function AccountMembers({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { members, name, mayManage } = loaderData;
  // Each member added starts the form again, empty.
  const added = useNotesAdded(addsAMember);

  return (
    <section id="members" className="flex flex-col gap-4">
      {mayManage && (
        <AddMemberForm
          key={added}
          name={name}
          invalid={invalidIn(actionData)}
        />
      )}
      {members.length === 0 ? (
        // A `note`, not an `alert`: an empty tab is nothing to interrupt a
        // screen reader for.
        <Alert role="note" className="border-0 bg-transparent px-0">
          <InformationCircleIcon aria-hidden className="size-4" />
          <AlertTitle>No Account members yet.</AlertTitle>
        </Alert>
      ) : (
        <ul aria-label="Account members" className="flex flex-col divide-y">
          {members.map((member) => (
            <li key={member.email} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium break-all">
                  {member.email}
                </span>
                <RoleBadges roles={member.roles} />
              </div>
              {mayManage && (
                // Keyed by their roles, so a save shows them as saved.
                <MemberControls
                  key={member.roles.join()}
                  name={name}
                  email={member.email}
                  roles={member.roles}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Whether a submission is the form adding a member. */
const addsAMember = (form: FormData) => form.get("intent") === "add";
