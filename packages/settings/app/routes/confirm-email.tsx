import { endSession } from "@poc/auth/react-router.server";
import { signOutRequired } from "@poc/frame/message";
import { Button } from "@poc/ui/components/button";
import { toastError } from "@poc/ui/components/sonner";
import { useEffect } from "react";
import {
  data,
  Link,
  type ShouldRevalidateFunctionArgs,
  useFetcher,
  useRouteLoaderData,
} from "react-router";

import {
  type EmailConfirmRefusal,
  type EmailLinkRefusal,
  settingsDataContext,
} from "../data/settings.server";
import { endedSession } from "../lib/session-ended";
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
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  if (form.get("intent") !== "confirmEmailChange") {
    throw data(null, { status: 400 });
  }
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
  try {
    await endSession(context);
  } catch (error) {
    // The email has changed whatever happens here: Auth0's sign-out still
    // ends Auth0's session, and each package's own ends within its
    // cookie's lifetime.
    console.error("Couldn't record the sign-out after an Email change", error);
  }
  return {
    ok: true as const,
    to: confirmed.value.to,
    sessionEnded: true as const,
  };
}

/** Once confirmed, the Session has ended: see `endedSession`. */
export function shouldRevalidate({
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return endedSession(actionResult) ? false : defaultShouldRevalidate;
}

/** Why the link can't be confirmed, in words, for the page. */
const refusals: Record<EmailLinkRefusal, string> = {
  devTenant: "Changing your email is off on this stage.",
  impersonating:
    "You can't confirm an email change for a User you're signed in as.",
  expired: "This link has expired.",
  replaced:
    "This link was replaced by a newer one: follow the link in the latest email.",
  cancelled: "This email change was cancelled.",
  confirmed: "This email change is already confirmed.",
  unknown:
    "This link isn't for you: check you're signed in as the User who asked for it.",
};

/** Why confirming failed, in words, for an error toast. */
const failures: Record<EmailConfirmRefusal | "failed", string> = {
  ...refusals,
  notSetUp: "Changing your email isn't set up here.",
  inUse: "That email is already in use",
  failed: "Something went wrong. Try again.",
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
 * everywhere, to sign in again with the new email. A link that can't be
 * confirmed says why, and leads back to My Information.
 */
export default function ConfirmEmail({ loaderData }: Route.ComponentProps) {
  const { token, change } = loaderData;
  const fetcher = useFetcher<typeof action>();
  const answer = fetcher.data;
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const shellOrigin = root?.shellOrigin;
  const signOutUrl = root?.signOutUrl;

  useEffect(() => {
    if (!answer) return;
    if (answer.ok) leaveThroughSignOut(shellOrigin, signOutUrl);
    else toastError(`Couldn't change your email: ${failures[answer.failure]}`);
  }, [answer, shellOrigin, signOutUrl]);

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
          Your email is now {answer.to}. Signing you out, to sign in again with
          it…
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
          Your Notifications so far stay with {oldEmail}: you won&apos;t see
          them once you&apos;ve changed it. New ones come to {newEmail}, and
          your Workers, Accounts and Notification preferences move to it.
        </p>
      </div>
      <p className="text-muted-foreground">
        You&apos;ll be signed out everywhere, to sign in again with {newEmail}.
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
