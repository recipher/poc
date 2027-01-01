import {
  askFga,
  fgaContext,
  recordActions,
} from "@poc/fga/react-router.server";
import { UsersIcon } from "@heroicons/react/20/solid";
import { toastError } from "@poc/ui/components/sonner";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { invalidIn, toastSubmission, useAdding } from "@poc/ui/react-router";
import { useState } from "react";
import { data, redirect } from "react-router";

import { AddMemberForm } from "../components/member-forms";
import { MemberItem } from "../components/member-item";
import { accountDataContext, askerForContext } from "../data/accounts.server";
import { memberRefusals } from "../lib/account-checks";
import {
  invalid,
  readMember,
  readMemberRoles,
} from "../lib/account-form.server";
import { accountPath } from "../lib/account-path";
import { memberFailure, memberToasts } from "../lib/account-toasts";
import { memberNoun } from "../lib/noun";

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
 * longer a member is left alone. An Account team member's change to someone
 * whose team covers the Account is a 400 too (`addMemberAs`).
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
  const askers = {
    asker: context.get(fgaContext),
    askerFor: context.get(askerForContext),
  };
  const back = redirect(accountPath(request, params.id, "/members"));

  if (intent === "add") {
    const submitted = await readMember(request);
    if (!submitted.ok) return submitted.response;
    const added = await askFga(context, () =>
      accounts.addMemberAs(askers, params.id, submitted.input),
    );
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
        : await askFga(context, () =>
            accounts.changeMemberRolesAs(askers, params.id, submitted.input),
          );
    if (changed.ok) return back;
    if (changed.failure === "notFound") throw data(null, { status: 404 });
    if (changed.failure === "archived") return archivedSince(params.id);
    if (changed.failure === "coversAccount") {
      return invalid({ email: memberRefusals.coversAccount }, { email });
    }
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
 * Says what changed once it's done, or keeps the page as it was if it fails
 * unexpectedly, saying so in the Remove dialog or a toast. A change to an Account Archived
 * since the form opened is refused with an error toast, and the page
 * reloads, read-only.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  // A clone, as the server action still has to read the body.
  const submitted = await request.clone().formData();
  const result = await toastSubmission(serverAction, request, memberToasts);
  if (result && "archived" in result) {
    toastError(`${memberFailure(submitted)}: it was Archived by someone else`);
  }
  return result;
}

/**
 * The Account's Members tab, at the Account's address plus `/members`: its
 * Account members, by email, with their roles. A User who may manage them
 * gets the form to add one above the list, and a menu on each one to
 * change their roles, one member's at a time, each switch saving as it's
 * flipped, or Remove them. Its section keeps `id="members"`, so `#members` opens it.
 */
export default function AccountMembers(props: Route.ComponentProps) {
  // An email half typed is for this Account, not the next one opened.
  return <Members key={props.params.id} {...props} />;
}

function Members({ loaderData, actionData }: Route.ComponentProps) {
  const { members, name, mayManage } = loaderData;
  // Each member added starts the form again, empty.
  const { adding, added } = useAdding({ intent: "add" });
  // Whose roles are being changed: one member's at a time.
  const [changing, setChanging] = useState<string | null>(null);

  return (
    <section id="members" className="flex flex-col gap-4">
      {mayManage && (
        <AddMemberForm
          key={added}
          name={name}
          adding={adding}
          invalid={invalidIn(actionData)}
        />
      )}
      {members.length === 0 ? (
        <NothingYet icon={UsersIcon} noun={memberNoun} />
      ) : (
        <ul aria-label="Account members" className="flex flex-col divide-y">
          {members.map((member) => (
            <MemberItem
              key={member.email}
              name={name}
              email={member.email}
              roles={member.roles}
              mayManage={mayManage}
              changing={changing === member.email}
              onChangingChange={(open) =>
                setChanging(open ? member.email : null)
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}
