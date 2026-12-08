"use client";

import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { FormField } from "@poc/ui/components/form-field";
import { Label } from "@poc/ui/components/label";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";

import { api, ApiError } from "../../../lib/api";
import { checkInvite, inviteFields } from "../../../lib/invite-checks";
import { usersKey, usersPath } from "../../../lib/queries";
import { useListSearch } from "../../../lib/search";
import {
  displayName,
  type Invitation,
  type InviteRequest,
  listHref,
  userHref,
} from "../../../lib/users";
import { AllUsersLink } from "../../../components/all-users-link";

/**
 * Inviting someone, beside the list: `/users/new`, a form for an email and
 * a name. Access creates the User with a password nobody is shown, and
 * gives back a link for them to set their own, which the page then shows
 * for the Administrator to copy and send themselves, since the tenant may
 * send no email. Leaving before copying it loses it. Done opens the new
 * User in place of this page, so Back doesn't return to a used form.
 */
export default function InviteUser() {
  const { search } = useListSearch();
  const router = useRouter();
  const queryClient = useQueryClient();
  const invite = useMutation({
    mutationFn: (request: InviteRequest) =>
      api<Invitation>(usersPath, { method: "POST", body: request }),
    onSuccess: ({ user }) => {
      toastSuccess(`Invited ${displayName(user)}`);
      // The new User belongs in the list.
      return queryClient.invalidateQueries({ queryKey: usersKey });
    },
    // An email a User has already stays on the form, to correct it.
    onError: (error, { name, email }) => {
      if (!emailTaken(error)) {
        toastError(`Couldn't invite ${name.trim() || email}: ${error.message}`);
      }
    },
  });
  const invited = invite.data;
  // An email a User has already shows by the Email, as the form's own
  // errors do, until it changes.
  const { error, variables } = invite;
  const refused = useMemo(
    () =>
      emailTaken(error) && variables
        ? { errors: { email: error.message }, values: { ...variables } }
        : undefined,
    [error, variables],
  );

  return (
    <article className="flex max-w-md flex-col gap-4">
      <title>Invite a User</title>
      <AllUsersLink search={search} />
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">Invite a User</h2>
        <p className="text-sm text-muted-foreground">
          {invited
            ? "Send them this link to set their password. It works for five days."
            : "Access creates their account, and gives you a link to send them, where they set their password."}
        </p>
      </div>
      {invited ? (
        <Invited
          invitation={invited}
          onDone={() => router.replace(userHref(invited.user.id, search))}
        />
      ) : (
        <InviteForm
          pending={invite.isPending}
          refused={refused}
          cancelHref={listHref(search)}
          onInvite={(request) => invite.mutate(request)}
        />
      )}
    </article>
  );
}

/** Whether `error` is the API's 409: a User has that email already. */
function emailTaken(error: Error | null): error is ApiError {
  return error instanceof ApiError && error.status === 409;
}

function InviteForm({
  pending,
  refused,
  cancelHref,
  onInvite,
}: {
  pending: boolean;
  /** The API's refusal of the last invite, by field, and what it was sent. */
  refused:
    { errors: { email: string }; values: Record<string, string> } | undefined;
  cancelHref: string;
  onInvite: (request: InviteRequest) => void;
}) {
  const checks = useInlineChecks({
    fields: inviteFields,
    check: checkInvite,
    idPrefix: "invite",
    server: refused,
  });
  const { onSubmit, ...form } = checks.form;
  return (
    <form
      className="flex flex-col gap-4"
      {...form}
      onSubmit={(event) => {
        onSubmit(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        onInvite({
          email: String(values.get("email")),
          name: String(values.get("name")),
        });
      }}
    >
      {/*
       * Not "off", which browsers ignore on a field that looks like personal
       * info: a token they don't know, so they don't offer the
       * Administrator's own details for someone else's.
       */}
      <FormField
        {...checks.field("email")}
        label="Email"
        hint="They'll sign in with this email"
      >
        {(control) => (
          <Input
            {...control}
            name="email"
            type="email"
            autoComplete="off-invite-email"
            required
          />
        )}
      </FormField>
      <FormField {...checks.field("name")} label="Name" hint="Their full name">
        {(control) => (
          <Input
            {...control}
            name="name"
            autoComplete="off-invite-name"
            required
          />
        )}
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending
            ? "Inviting…"
            : checks.toFix
              ? `Invite (${checks.toFix} to fix)`
              : "Invite"}
        </Button>
        <Button variant="outline" asChild>
          <Link href={cancelHref}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

function Invited({
  invitation,
  onDone,
}: {
  invitation: Invitation;
  onDone: () => void;
}) {
  const id = useId();
  const [copied, setCopied] = useState<"copied" | "failed">();
  return (
    <div className="flex flex-col gap-4">
      <p>
        Invited {invitation.user.name} ({invitation.user.email}).
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-link`}>Invite link</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-link`}
            readOnly
            value={invitation.link}
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(invitation.link);
                setCopied("copied");
              } catch {
                // A frame may not be allowed the clipboard.
                setCopied("failed");
              }
            }}
          >
            Copy link
          </Button>
        </div>
        <p role="status" className="text-sm text-muted-foreground">
          {copied === "copied"
            ? "Copied."
            : copied === "failed"
              ? "Couldn’t copy: select the link and copy it yourself."
              : ""}
        </p>
      </div>
      <Button className="self-start" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
