import { Button } from "@poc/ui/components/button";
import { toastError } from "@poc/ui/components/sonner";
import { useEffect, useState } from "react";
import { data, useFetcher } from "react-router";

import {
  type PasswordLink,
  settingsDataContext,
} from "../data/settings.server";

import type { Route } from "./+types/password";

export async function loader({ context }: Route.LoaderArgs) {
  return { link: await context.get(settingsDataContext).passwordLink() };
}

/**
 * Sends the password link. A refusal says why; Auth0 failing says only that
 * something went wrong, with a 502 so the tab isn't reloaded.
 */
export async function action({ context }: Route.ActionArgs) {
  try {
    const sent = await context.get(settingsDataContext).sendPasswordLink();
    return sent.ok ? { sent: true as const } : { refused: sent.failure };
  } catch (error) {
    console.error(error);
    return data({ failed: true as const }, { status: 502 });
  }
}

/** What each outcome that isn't a sent link says, in an error toast. */
const failures = {
  failed: "Couldn't send the link: something went wrong. Try again.",
  tooSoon:
    "A link was sent less than a minute ago. Check your email, or try again in a minute.",
  impersonating:
    "You're impersonating this User, so you can't send them a link.",
};

/**
 * Whether the User may ask for another link: once the wait the loader gave
 * has passed, counted in the browser from when the tab loaded it.
 */
function useWaited(link: PasswordLink) {
  const [waited, setWaited] = useState<PasswordLink | undefined>();
  useEffect(() => {
    if (link.waitSeconds === 0) return;
    const timer = setTimeout(() => setWaited(link), link.waitSeconds * 1000);
    return () => clearTimeout(timer);
  }, [link]);
  return link.waitSeconds === 0 || waited === link;
}

/**
 * The Password tab: Auth0's own link to set a new password, emailed to the
 * User, so no password passes through Settings. At most one a minute.
 * During an Impersonation it can't be sent.
 */
export default function Password({ loaderData }: Route.ComponentProps) {
  const { link } = loaderData;
  const fetcher = useFetcher<typeof action>();
  const waited = useWaited(link);
  const sending = fetcher.state !== "idle";
  // Sent within the last minute, whether from this page or before it loaded.
  const sent = link.waitSeconds > 0;

  const outcome = fetcher.data;
  useEffect(() => {
    if (!outcome) return;
    if ("failed" in outcome) toastError(failures.failed);
    else if (outcome.refused) toastError(failures[outcome.refused]);
  }, [outcome]);

  return (
    <section aria-labelledby="password-heading" className="flex flex-col gap-4">
      <h2 id="password-heading" className="text-xl font-semibold">
        Password
      </h2>
      <p className="text-sm">
        We'll email a link to set a new password to {link.email}.
      </p>
      <fetcher.Form method="post" className="flex items-center gap-4">
        <Button
          type="submit"
          disabled={link.impersonating || !waited || sending}
        >
          Send link
        </Button>
        {sent && (
          <p role="status" className="text-sm text-muted-foreground">
            Sent: check your email
          </p>
        )}
      </fetcher.Form>
      {link.impersonating && (
        <p className="text-sm text-muted-foreground">
          You're impersonating this User, so you can't send them a link. Only
          they can ask for one.
        </p>
      )}
    </section>
  );
}
