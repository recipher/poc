import { signInAgainUrl } from "@poc/auth/react-router";
import { shellHref } from "@poc/frame/shell";
import { Alert, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Moment } from "@poc/ui/components/moment";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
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

const emailFieldRefusals = ["malformed", "own", "inUse"] as const;
type EmailFieldRefusal = (typeof emailFieldRefusals)[number];

const isFieldRefusal = (
  failure: EmailChangeRefusal | "failed",
): failure is EmailFieldRefusal =>
  emailFieldRefusals.some((refusal) => refusal === failure);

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

const emailChangeOffNotes: Record<EmailChangeOff, string> = {
  devTenant:
    "Changing your email is off on this stage, which shares its sign-in with other stages: their records would keep your old email.",
  noEmail:
    "Changing your email is off on this stage, which doesn't send email yet: we couldn't send you the link to confirm it.",
};

const emailParam = "email";

/** User's email and Email change flow (ADR 0031). */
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

  if (answer !== answered) {
    setAnswered(answer);
    if (answer?.ok) setChanging(false);
  }

  const back = `/info?${new URLSearchParams({ [emailParam]: submitted })}`;
  const signInAgain =
    answer && !answer.ok && answer.failure === "signInAgain"
      ? signInAgainUrl(
          shellOrigin
            ? shellHref(shellOrigin, "settings", locationOf(back))
            : back,
        )
      : undefined;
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
                fetcher.reset();
                setChanging(true);
              }}
            >
              Change
            </Button>
          </div>
          {impersonating ? (
            <p className="text-xs text-muted-foreground">
              You can’t change {name}’s email while you’re signed in as them.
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

const emailHint =
  "We'll email a link to the new address. Your email changes only once you follow it, within 24 hours, while signed in.";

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
  Form: FetcherWithComponents<unknown>["Form"];
  ownEmail: string;
  typed: string;
  sending: boolean;
  refused: InlineRefusal<"email"> | undefined;
  signInAgain: string | undefined;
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

function locationOf(pathAndSearch: string) {
  const { pathname, search } = new URL(pathAndSearch, "http://settings");
  return { path: pathname, search, hash: "" };
}

/** Pending Email change (ADR 0042). */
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
      className="max-w-xl"
    >
      <Alert role="note">
        <AlertDescription className="flex flex-col gap-1">
          {askedBy && (
            <span>
              {askedBy.name || askedBy.email} asked to change your email to{" "}
              {newEmail}.
            </span>
          )}
          <span>
            Waiting for you to follow the link sent to {newEmail}, to change
            your email to it.
          </span>
          <span>
            Expires <Moment at={expiresAt} />.
          </span>
        </AlertDescription>
        <div className="col-start-2 mt-1">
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
      </Alert>
    </fetcher.Form>
  );
}
