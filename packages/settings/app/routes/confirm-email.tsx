import { endSession, getSid } from "@poc/auth/react-router.server";
import { signOutRequired } from "@poc/frame/message";
import { Button } from "@poc/ui/components/button";
import { toastError } from "@poc/ui/components/sonner";
import { useEffect, useState } from "react";
import { data, Link, useFetcher, useRouteLoaderData } from "react-router";

import {
  type EmailConfirmRefusal,
  type EmailLinkRefusal,
  settingsDataContext,
} from "../data/settings.server";
import { infoMessages } from "../lib/info-checks";
import { messages } from "../lib/messages";
import { revalidateUnlessSessionEnded } from "../lib/session-ended";
import type { loader as rootLoader } from "../root";

import type { Route } from "./+types/confirm-email";

/** The link's token, from `?token=`. */
function tokenIn(request: Request) {
  return new URL(request.url).searchParams.get("token") ?? "";
}

/**
 * The Email change the link confirms, or why it can't be: nothing changes
 * until the User clicks, so a mail scanner opening the link confirms
 * nothing.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const settings = context.get(settingsDataContext);
  const token = tokenIn(request);
  return { token, change: await settings.emailChangeToConfirm(token) };
}

/**
 * Confirms the Email change (ADR 0031), then ends the User's Session
 * everywhere, by its `sid` (ADR 0005), since its claims carry the old
 * email: the page then leaves through sign-out at the top level. Auth0
 * failing answers `failed`, with a 502, and the User stays signed in to try
 * again.
 *
 * If the Session can't be ended, the email has changed all the same: it
 * answers `signOut`, with a 502 and the new email, and the page offers Sign
 * out everywhere, the `endSession` intent, which tries again.
 *
 * If the User's Connections can't be ended, the email change stands and the
 * Session still ends. The answer says `connectionsLeft`, and the page tells
 * the User to disconnect them once signed in again (ADR 0102).
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = form.get("intent");
  if (intent === "endSession") return endedEverywhere(context);
  if (intent !== "confirmEmailChange") throw data(null, { status: 400 });
  const settings = context.get(settingsDataContext);
  let confirmed;
  try {
    confirmed = await settings.confirmEmailChange(String(form.get("token")));
  } catch (error) {
    console.error(error);
    return data(
      { ok: false as const, failure: "failed" as const },
      { status: 502 },
    );
  }
  if (!confirmed.ok) return { ok: false as const, failure: confirmed.failure };
  const { to, connectionsLeft } = confirmed.value;
  return endedEverywhere(context, { to, connectionsLeft });
}

/** What an Email change just confirmed did, for the page to say. */
interface Changed {
  /** The new email. */
  to: string;
  /** Whether the User's Connections couldn't be ended. */
  connectionsLeft?: true;
}

/**
 * Ends the request's Session everywhere, answering `sessionEnded`, or
 * `signOut`, with a 502, if it couldn't. Once it has, it puts `Session
 * ended` on the Bus for Service's Trails (ADR 0037), best-effort. `changed`
 * is the Email change, if it has just been confirmed.
 */
async function endedEverywhere(
  context: Route.ActionArgs["context"],
  changed?: Changed,
) {
  try {
    await endSession(context);
  } catch (error) {
    console.error("Couldn't end the Session after an Email change", error);
    return data(
      { ok: false as const, failure: "signOut" as const, changed },
      { status: 502 },
    );
  }
  const sid = getSid(context);
  if (sid) await context.get(settingsDataContext).sessionEnded(sid);
  return { ok: true as const, changed, sessionEnded: true as const };
}

/** Not once confirming has ended the Session. */
export const shouldRevalidate = revalidateUnlessSessionEnded;

/** Why the link can't be confirmed, in words, for the page. */
const refusals: Record<EmailLinkRefusal, string> = {
  devTenant: messages.emailChangeOff,
  impersonating:
    "You can't confirm an email change for a User you're signed in as.",
  expired: "This link has expired.",
  replaced:
    "This link was replaced by a newer one: follow the link in the latest email.",
  cancelled: "This email change was cancelled.",
  confirmed: "This email change is already confirmed.",
  unknown:
    "We don't know this link: check you followed the whole link from the latest email, or start again from My Information.",
  notYours:
    "This link isn't for you: check you're signed in as the User who asked for it.",
};

/** Why confirming failed, in words, for an error toast. */
const failures: Record<EmailConfirmRefusal | "failed", string> = {
  ...refusals,
  notSetUp: messages.emailChangeNotSetUp,
  inUse: infoMessages.inUse,
  failed: messages.failed,
};

/**
 * Sends the whole window to Auth0's sign-out: framed, by asking the Shell
 * (`poc:sign-out-required`, which a Bridged Shell passes to its Bridge),
 * since a frame can't send the top window anywhere; at the top level, as in
 * Isolation, itself.
 */
function leaveThroughSignOut(
  shellOrigin: string | undefined,
  signOutUrl: string | undefined,
) {
  if (window.parent !== window && shellOrigin) {
    window.parent.postMessage(signOutRequired, shellOrigin);
  } else if (signOutUrl) {
    window.open(signOutUrl, "_top");
  }
}

/**
 * The page an Email change's link opens (`/info/confirm-email?token=…`):
 * the change, a warning that the User's Notifications so far stay with the
 * old email, and Confirm. Once confirmed, the User is signed out
 * everywhere, to sign in again with the new email, once they've been told if
 * their Connections couldn't be ended. A link that can't be
 * confirmed says why, and leads back to My Information.
 */
export default function ConfirmEmail({ loaderData }: Route.ComponentProps) {
  const { token, change } = loaderData;
  const fetcher = useFetcher<typeof action>();
  const answer = fetcher.data;
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const shellOrigin = root?.shellOrigin;
  const signOutUrl = root?.signOutUrl;
  // The change, once made: a retried sign-out's answer doesn't say it.
  const [changed, setChanged] = useState<Changed>();
  const justChanged =
    answer && "changed" in answer ? answer.changed : undefined;
  if (justChanged && justChanged !== changed) setChanged(justChanged);
  // Stay to say so, unless the page already has, beside a failed sign-out.
  const stays = justChanged?.connectionsLeft === true;

  useEffect(() => {
    if (!answer) return;
    if (answer.ok) {
      if (!stays) leaveThroughSignOut(shellOrigin, signOutUrl);
    } else if (answer.failure !== "signOut") {
      toastError(`Couldn't change your email: ${failures[answer.failure]}`);
    }
  }, [answer, stays, shellOrigin, signOutUrl]);

  if (answer && !answer.ok && answer.failure === "signOut") {
    return (
      <section
        aria-labelledby="confirm-heading"
        className="flex max-w-xl flex-col gap-3 text-sm"
      >
        <h2 id="confirm-heading" className="text-xl font-semibold">
          Confirm your new email
        </h2>
        <p>
          Your email is now {changed?.to}, but we couldn’t sign you out
          everywhere, so you’re still signed in with your old one.
        </p>
        {changed?.connectionsLeft && <ConnectionsLeft />}
        <fetcher.Form method="post">
          <Button
            type="submit"
            name="intent"
            value="endSession"
            size="sm"
            disabled={fetcher.state !== "idle"}
          >
            Sign out everywhere
          </Button>
        </fetcher.Form>
      </section>
    );
  }

  if (answer?.ok && stays) {
    return (
      <section
        aria-labelledby="confirm-heading"
        className="flex max-w-xl flex-col gap-3 text-sm"
      >
        <h2 id="confirm-heading" className="text-xl font-semibold">
          Confirm your new email
        </h2>
        <p>
          Your email is now {changed?.to}. Sign out, to sign in again with it.
        </p>
        <ConnectionsLeft />
        <div>
          <Button
            type="button"
            size="sm"
            onClick={() => leaveThroughSignOut(shellOrigin, signOutUrl)}
          >
            Sign out
          </Button>
        </div>
      </section>
    );
  }

  if (answer?.ok) {
    return (
      <section
        aria-labelledby="confirm-heading"
        className="flex max-w-xl flex-col gap-3 text-sm"
      >
        <h2 id="confirm-heading" className="text-xl font-semibold">
          Confirm your new email
        </h2>
        <p>
          Your email is now {changed?.to}. Signing you out, to sign in again
          with it…
        </p>
        {signOutUrl && (
          <p className="text-xs text-muted-foreground">
            If nothing happens,{" "}
            <a href={signOutUrl} target="_top" className="underline">
              Sign out
            </a>
            .
          </p>
        )}
      </section>
    );
  }

  if (!change.ok) {
    return (
      <section
        aria-labelledby="change-heading"
        className="flex max-w-xl flex-col gap-3 text-sm"
      >
        <h2 id="change-heading" className="text-xl font-semibold">
          Email change
        </h2>
        <p>{refusals[change.failure]}</p>
        <p>
          <Link to="/info" className="underline">
            Back to My Information
          </Link>
        </p>
      </section>
    );
  }

  const { oldEmail, newEmail } = change.value;
  return (
    <section
      aria-labelledby="confirm-heading"
      className="flex max-w-xl flex-col gap-3 text-sm"
    >
      <h2 id="confirm-heading" className="text-xl font-semibold">
        Confirm your new email
      </h2>
      <p>
        Change the email you sign in with from {oldEmail} to {newEmail}?
      </p>
      <div role="note" className="rounded-md border p-3 text-xs">
        <p>
          Your Notifications so far stay with {oldEmail}: you won’t see them
          once you’ve changed it. New ones come to {newEmail}, and your Workers,
          Accounts and Notification preferences move to it.
        </p>
      </div>
      <p className="text-muted-foreground">
        You’ll be signed out everywhere, to sign in again with {newEmail}.
      </p>
      <fetcher.Form method="post">
        <input type="hidden" name="token" value={token} />
        <Button
          type="submit"
          name="intent"
          value="confirmEmailChange"
          size="sm"
          disabled={fetcher.state !== "idle"}
        >
          Confirm new email
        </Button>
      </fetcher.Form>
    </section>
  );
}

/** The User's Connections couldn't be ended, and what they can do about it. */
function ConnectionsLeft() {
  return (
    <p role="alert" className="text-destructive">
      We couldn’t end your Connections, so External agents may still be able to
      read as you. Once you’ve signed in again, disconnect them in Settings,
      under Connections.
    </p>
  );
}
