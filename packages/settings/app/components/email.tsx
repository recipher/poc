import { signInAgainUrl } from "@poc/auth/react-router";
import { shellHref } from "@poc/frame/shell";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { exactTime } from "@poc/ui/lib/relative-time";
import { useEffect, useMemo, useState } from "react";
import {
  type FetcherWithComponents,
  useFetcher,
  useRouteLoaderData,
  useSearchParams,
} from "react-router";

import type { PendingEmailChange } from "../data/email-change.server";
import type {
  EmailChangeOff,
  EmailChangeRefusal,
} from "../data/settings.server";
import { checkNewEmail, emailFields, infoMessages } from "../lib/info-checks";
import { messages } from "../lib/messages";
import type { loader as rootLoader } from "../root";
import type { action } from "../routes/info";

import type { InlineRefusal } from "./inline-refusal";

/** Refusals of the email typed, which show by the field rather than as a toast. */
const emailFieldRefusals = ["malformed", "own", "inUse"] as const;
type EmailFieldRefusal = (typeof emailFieldRefusals)[number];

const isFieldRefusal = (
  failure: EmailChangeRefusal | "failed",
): failure is EmailFieldRefusal =>
  emailFieldRefusals.some((refusal) => refusal === failure);

/** Why an Email change wasn't started, in words, for an error toast. */
const emailChangeRefusals: Record<
  Exclude<EmailChangeRefusal, "signInAgain" | EmailFieldRefusal> | "failed",
  string
> = {
  devTenant: messages.emailChangeOff,
  noEmail: messages.emailChangeOff,
  impersonating: "You can't change the email of a User you're signed in as.",
  notSetUp: messages.emailChangeNotSetUp,
  failed: messages.failed,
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
export function Email({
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
          shellOrigin
            ? shellHref(shellOrigin, "settings", locationOf(back))
            : back,
        )
      : undefined;
  // A refusal of the email typed shows by the field, as the browser's own
  // checks do: one only the server can say (another User has it) until the
  // email changes.
  const refused = useMemo(
    () =>
      answer && !answer.ok && isFieldRefusal(answer.failure)
        ? {
            errors: { email: infoMessages[answer.failure] },
            values: { email: answer.values.email },
          }
        : undefined,
    [answer],
  );

  // Each answer shows its toast once, or sends the window to sign in again.
  useEffect(() => {
    if (!answer) return;
    if (answer.ok) {
      toastSuccess(
        `We've sent a link to ${answer.newEmail}. Follow it within 24 hours to change your email.`,
      );
    } else if (
      answer.failure !== "signInAgain" &&
      !isFieldRefusal(answer.failure)
    ) {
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
        <EmailForm
          Form={fetcher.Form}
          ownEmail={email}
          typed={typed ?? ""}
          sending={fetcher.state !== "idle"}
          refused={refused}
          signInAgain={signInAgain}
          onSubmit={setSubmitted}
          onCancel={() => setChanging(false)}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <span>{email}</span>
            <Button
              variant="outline"
              size="xs"
              aria-label="Change email"
              disabled={!allowed}
              onClick={() => {
                // The form opens afresh, without the last refusal.
                fetcher.reset();
                setChanging(true);
              }}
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

/** The new email's hint, which an error replaces. */
const emailHint =
  "We'll email a link to the new address. Your email changes only once you follow it, within 24 hours, while signed in.";

/**
 * The form to start an Email change. The browser checks the new email as
 * the User leaves it and on Send link; the server is the authority, and its
 * refusal of the email, such as one another User has, shows the same way.
 */
function EmailForm({
  Form,
  ownEmail,
  typed,
  sending,
  refused,
  signInAgain,
  onSubmit,
  onCancel,
}: {
  /** The email's fetcher's form, which sends it. */
  Form: FetcherWithComponents<unknown>["Form"];
  /** The User's email, which can't be the new one. */
  ownEmail: string;
  /** The address typed before signing in again, or "". */
  typed: string;
  /** Whether the last Send link is on its way. */
  sending: boolean;
  /** The server's refusal of the email sent, and what was sent. */
  refused: InlineRefusal<"email"> | undefined;
  /** Where to sign in again, if the server asked for it. */
  signInAgain: string | undefined;
  /** Called with the email sent, trimmed. */
  onSubmit: (email: string) => void;
  onCancel: () => void;
}) {
  const checks = useInlineChecks({
    fields: emailFields,
    check: (values) => checkNewEmail(values, ownEmail),
    idPrefix: "email-change",
    server: refused,
  });
  const { onSubmit: check, ...form } = checks.form;
  return (
    <Form
      method="post"
      aria-label="Change email"
      className="flex max-w-sm flex-col gap-2"
      {...form}
      onSubmit={(event) => {
        check(event);
        if (event.defaultPrevented) return;
        onSubmit(String(new FormData(event.currentTarget).get("email")).trim());
      }}
    >
      <FormField {...checks.field("email")} label="New email" hint={emailHint}>
        {(control) => (
          <Input
            {...control}
            name="email"
            type="email"
            defaultValue={typed}
            autoComplete="off-email-change-email"
            required
          />
        )}
      </FormField>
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
          disabled={sending}
        >
          {checks.toFix ? `Send link (${checks.toFix} to fix)` : "Send link"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}

/** A path and query as the Location `shellHref` takes. */
function locationOf(pathAndSearch: string) {
  const { pathname, search } = new URL(pathAndSearch, "http://settings");
  return { path: pathname, search, hash: "" };
}

/**
 * A pending Email change: who asked for it, when someone else did (ADR
 * 0042), the new address, when its link expires (in the reader's time
 * zone), and Cancel, with a toast.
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
  const { newEmail, expiresAt, askedBy } = pending;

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
      {askedBy && (
        <p>
          {askedBy.name || askedBy.email} asked to change your email to{" "}
          {newEmail}.
        </p>
      )}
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
