import { signInAgainUrl } from "@poc/auth/react-router";
import { getSignedInAt } from "@poc/auth/react-router.server";
import { shellHref } from "@poc/frame/shell";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { exactTime } from "@poc/ui/lib/relative-time";
import { useEffect, useId, useState } from "react";
import {
  data,
  useFetcher,
  useRouteLoaderData,
  useSearchParams,
} from "react-router";

import {
  type EmailChangeOff,
  type EmailChangeRefusal,
  type PendingEmailChange,
  settingsDataContext,
} from "../data/settings.server";
import type { loader as rootLoader } from "../root";

import type { Route } from "./+types/info";

export async function loader({ context }: Route.LoaderArgs) {
  const settings = context.get(settingsDataContext);
  return {
    me: await settings.me(),
    impersonating: settings.impersonating,
    emailChangeOff: settings.emailChangeOff,
  };
}

/**
 * Changes the User's name, or starts or cancels an Email change, as the
 * form's `intent` says. An Email change needs a recent sign-in, so it's
 * given when the User last signed in. Auth0 or Novu failing answers
 * `failed`, with a 502 so the page isn't reloaded.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const settings = context.get(settingsDataContext);
  const intent = form.get("intent");
  if (intent === "rename") {
    return {
      intent: "rename" as const,
      ...(await settings.rename(String(form.get("name")))),
    };
  }
  if (intent === "startEmailChange") {
    try {
      const started = await settings.startEmailChange(
        String(form.get("email")),
        { authTime: getSignedInAt(context) },
      );
      return started.ok
        ? {
            intent: "startEmailChange" as const,
            ok: true as const,
            newEmail: started.value.newEmail,
          }
        : {
            intent: "startEmailChange" as const,
            ok: false as const,
            failure: started.failure,
          };
    } catch (error) {
      console.error(error);
      return data(
        {
          intent: "startEmailChange" as const,
          ok: false as const,
          failure: "failed" as const,
        },
        { status: 502 },
      );
    }
  }
  if (intent === "cancelEmailChange") {
    return {
      intent: "cancelEmailChange" as const,
      ...(await settings.cancelEmailChange()),
    };
  }
  throw data(null, { status: 400 });
}

/**
 * My Information: the User's name and email, each of which they can change
 * (the Impersonated User's during an Impersonation, when they can't).
 */
export default function Info({ loaderData }: Route.ComponentProps) {
  const { me, impersonating, emailChangeOff } = loaderData;
  return (
    <section aria-labelledby="info-heading" className="flex flex-col gap-4">
      <h2 id="info-heading" className="text-xl font-semibold">
        My Information
      </h2>
      <dl className="grid max-w-xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Name</dt>
        <dd>
          <Name name={me.name} impersonating={impersonating} />
        </dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>
          <Email
            name={me.name}
            email={me.email}
            pending={me.emailChange}
            impersonating={impersonating}
            off={emailChangeOff}
          />
        </dd>
      </dl>
    </section>
  );
}

/**
 * The User's name, and Change, which opens a form to change it. Once saved,
 * it shows the name saved, which the Session (and so the loader) has only
 * from the User's next sign-in. During an Impersonation, Change is
 * disabled, with a note.
 */
function Name({
  name,
  impersonating,
}: {
  name: string;
  impersonating: boolean;
}) {
  const fetcher = useFetcher<typeof action>();
  const answer = fetcher.data?.intent === "rename" ? fetcher.data : undefined;
  const [changing, setChanging] = useState(false);
  const [submitted, setSubmitted] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [answered, setAnswered] = useState(answer);
  const field = useId();

  // A save closes the form, showing the name saved. Done while rendering,
  // once for each answer, rather than in an effect.
  if (answer !== answered) {
    setAnswered(answer);
    if (answer?.ok) {
      setSaved(submitted);
      setChanging(false);
    }
  }

  // Each answer shows its toast once.
  useEffect(() => {
    if (!answer) return;
    if (answer.ok) {
      toastSuccess("Saved your name. It shows from your next sign-in.");
    } else {
      toastError(`Couldn't save your name: ${answer.error}`);
    }
  }, [answer]);

  const shown = saved ?? name;

  if (!changing) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <span>{shown}</span>
          <Button
            variant="outline"
            size="xs"
            aria-label="Change name"
            disabled={impersonating}
            onClick={() => setChanging(true)}
          >
            Change
          </Button>
        </div>
        {impersonating && (
          <p className="text-xs text-muted-foreground">
            You can&apos;t change {shown}&apos;s name while you&apos;re signed
            in as them.
          </p>
        )}
      </div>
    );
  }

  return (
    <fetcher.Form
      method="post"
      aria-label="Change name"
      className="flex max-w-sm flex-col gap-2"
      onSubmit={(event) =>
        setSubmitted(
          String(new FormData(event.currentTarget).get("name")).trim(),
        )
      }
    >
      <Label htmlFor={field}>Name</Label>
      <Input id={field} name="name" defaultValue={shown} required />
      <p className="text-xs text-muted-foreground">
        Your new name shows in the header, and on the Changes you make, from
        your next sign-in.
      </p>
      <div className="flex gap-2">
        <Button type="submit" name="intent" value="rename" size="sm">
          Save
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setChanging(false)}
        >
          Cancel
        </Button>
      </div>
    </fetcher.Form>
  );
}

/** Why an Email change wasn't started, in words, for an error toast. */
const emailChangeRefusals: Record<
  Exclude<EmailChangeRefusal, "signInAgain"> | "failed",
  string
> = {
  devTenant: "Changing your email is off on this stage.",
  noEmail: "Changing your email is off on this stage.",
  impersonating: "You can't change the email of a User you're signed in as.",
  malformed: "Enter an email address.",
  own: "That's already your email.",
  inUse: "That email is already in use",
  notSetUp: "Changing your email isn't set up here.",
  failed: "Something went wrong. Try again.",
};

/** Why the Email change is off on this stage, in words, beside Change. */
const emailChangeOffNotes: Record<EmailChangeOff, string> = {
  devTenant:
    "Changing your email is off on this stage, which shares its sign-in with other stages: their records would keep your old email.",
  noEmail:
    "Changing your email is off on this stage, which doesn't send email yet: we couldn't send you the link to confirm it.",
};

/** The query that opens the email form, with the address typed. */
const emailParam = "email";

/**
 * The User's email, and Change, which opens a form to start an Email change
 * (ADR 0031): a link to confirm it, emailed to the new address. Nothing
 * changes until it's followed, so a pending change shows here, with when it
 * expires, and Cancel. Starting one needs a sign-in in the last 5 minutes:
 * otherwise the whole window signs in again, coming back to this form with
 * the address typed (`?email=`). On a stage that shares the dev tenant, on
 * one that doesn't send email, and during an Impersonation, Change is
 * disabled, with a note.
 */
function Email({
  name,
  email,
  pending,
  impersonating,
  off,
}: {
  name: string;
  email: string;
  pending: PendingEmailChange | undefined;
  impersonating: boolean;
  /** Why the Email change is off on this stage, if it is. */
  off: EmailChangeOff | undefined;
}) {
  const [searchParams] = useSearchParams();
  const typed = searchParams.get(emailParam);
  const allowed = !off && !impersonating;
  const fetcher = useFetcher<typeof action>();
  const answer =
    fetcher.data?.intent === "startEmailChange" ? fetcher.data : undefined;
  const [changing, setChanging] = useState(allowed && typed !== null);
  const [answered, setAnswered] = useState(answer);
  const [submitted, setSubmitted] = useState("");
  const shellOrigin =
    useRouteLoaderData<typeof rootLoader>("root")?.shellOrigin;
  const field = useId();

  // Sent, the form closes, and the pending change shows in its place.
  if (answer !== answered) {
    setAnswered(answer);
    if (answer?.ok) setChanging(false);
  }

  // Signing in again comes back to this form, with the address typed: at
  // its Shell URL when framed, at its own in Isolation.
  const back = `/info?${new URLSearchParams({ [emailParam]: submitted })}`;
  const signInAgain =
    answer && !answer.ok && answer.failure === "signInAgain"
      ? signInAgainUrl(
          shellOrigin ? shellHref(shellOrigin, "settings", url(back)) : back,
        )
      : undefined;

  // Each answer shows its toast once, or sends the window to sign in again.
  useEffect(() => {
    if (!answer) return;
    if (answer.ok) {
      toastSuccess(
        `We've sent a link to ${answer.newEmail}. Follow it within 24 hours to change your email.`,
      );
    } else if (answer.failure !== "signInAgain") {
      toastError(
        `Couldn't change your email: ${emailChangeRefusals[answer.failure]}`,
      );
    }
  }, [answer]);
  useEffect(() => {
    // Auth0's page can't be framed, so the whole window goes.
    if (signInAgain) window.open(signInAgain, "_top");
  }, [signInAgain]);

  return (
    <div className="flex flex-col gap-2">
      {changing ? (
        <fetcher.Form
          method="post"
          aria-label="Change email"
          className="flex max-w-sm flex-col gap-2"
          onSubmit={(event) =>
            setSubmitted(
              String(new FormData(event.currentTarget).get("email")).trim(),
            )
          }
        >
          <Label htmlFor={field}>New email</Label>
          <Input
            id={field}
            name="email"
            type="email"
            defaultValue={typed ?? ""}
            required
          />
          <p className="text-xs text-muted-foreground">
            We&apos;ll email a link to the new address. Your email changes only
            once you follow it, within 24 hours, while signed in.
          </p>
          {signInAgain && (
            <p className="text-xs">
              To change your email, sign in again first.{" "}
              <a href={signInAgain} target="_top" className="underline">
                Sign in again
              </a>
            </p>
          )}
          <div className="flex gap-2">
            <Button
              type="submit"
              name="intent"
              value="startEmailChange"
              size="sm"
              disabled={fetcher.state !== "idle"}
            >
              Send link
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setChanging(false)}
            >
              Cancel
            </Button>
          </div>
        </fetcher.Form>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <span>{email}</span>
            <Button
              variant="outline"
              size="xs"
              aria-label="Change email"
              disabled={!allowed}
              onClick={() => setChanging(true)}
            >
              Change
            </Button>
          </div>
          {impersonating ? (
            <p className="text-xs text-muted-foreground">
              You can&apos;t change {name}&apos;s email while you&apos;re signed
              in as them.
            </p>
          ) : (
            off && (
              <p className="text-xs text-muted-foreground">
                {emailChangeOffNotes[off]}
              </p>
            )
          )}
        </div>
      )}
      {pending && (
        <PendingChange pending={pending} impersonating={impersonating} />
      )}
    </div>
  );
}

/** A path and query as a Location, for `shellHref`. */
function url(pathAndSearch: string) {
  const { pathname, search } = new URL(pathAndSearch, "http://settings");
  return { path: pathname, search, hash: "" };
}

/**
 * A pending Email change: the new address, when its link expires (in the
 * reader's time zone), and Cancel, with a toast.
 */
function PendingChange({
  pending,
  impersonating,
}: {
  pending: PendingEmailChange;
  impersonating: boolean;
}) {
  const fetcher = useFetcher<typeof action>();
  const answer =
    fetcher.data?.intent === "cancelEmailChange" ? fetcher.data : undefined;
  const { newEmail, expiresAt } = pending;

  useEffect(() => {
    if (!answer) return;
    if (answer.ok) toastSuccess(`Cancelled the change to ${newEmail}.`);
    else
      toastError("You can't cancel the change of a User you're signed in as.");
    // Once per answer: the address is the one it was for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer]);

  return (
    <fetcher.Form
      method="post"
      role="group"
      aria-label="Pending email change"
      className="flex max-w-xl flex-col gap-1 rounded-md border p-3 text-xs"
    >
      <p>
        Waiting for you to follow the link sent to {newEmail}, to change your
        email to it.
      </p>
      <p className="text-muted-foreground">
        Expires{" "}
        <time
          dateTime={expiresAt.toISOString()}
          // In the reader's time zone, which the server doesn't know.
          suppressHydrationWarning
        >
          {exactTime(expiresAt)}
        </time>
        .
      </p>
      <div>
        <Button
          type="submit"
          name="intent"
          value="cancelEmailChange"
          variant="outline"
          size="xs"
          disabled={impersonating || fetcher.state !== "idle"}
        >
          Cancel change
        </Button>
      </div>
    </fetcher.Form>
  );
}
