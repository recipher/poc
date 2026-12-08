import { signInAgainUrl } from "@poc/auth/react-router";
import { getSignedInAt } from "@poc/auth/react-router.server";
import { shellHref } from "@poc/frame/shell";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import {
  type FieldErrors,
  useInlineChecks,
} from "@poc/ui/hooks/use-inline-checks";
import { exactTime } from "@poc/ui/lib/relative-time";
import { useEffect, useMemo, useState } from "react";
import {
  data,
  type FetcherWithComponents,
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
import {
  checkName,
  checkNewEmail,
  emailFields,
  infoMessages,
  nameFields,
  type NameField,
} from "../lib/info-checks";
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
    const name = String(form.get("name"));
    return {
      intent: "rename" as const,
      ...(await settings.rename(name)),
      values: { name },
    };
  }
  if (intent === "startEmailChange") {
    const email = String(form.get("email"));
    try {
      const started = await settings.startEmailChange(email, {
        authTime: getSignedInAt(context),
      });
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
            values: { email },
          };
    } catch (error) {
      console.error(error);
      return data(
        {
          intent: "startEmailChange" as const,
          ok: false as const,
          failure: "failed" as const,
          values: { email },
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

/** The server's refusal of a form's fields, and what the form sent. */
type InlineRefusal<F extends string> = {
  errors: FieldErrors<F>;
  values: Record<string, string>;
};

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

  // A save closes the form, showing the name saved. Done while rendering,
  // once for each answer, rather than in an effect.
  if (answer !== answered) {
    setAnswered(answer);
    if (answer?.ok) {
      setSaved(submitted);
      setChanging(false);
    }
  }

  // Each answer shows its toast once, but a refused name shows by the field.
  useEffect(() => {
    if (!answer) return;
    if (answer.ok) {
      toastSuccess("Saved your name. It shows from your next sign-in.");
    } else if (!answer.field) {
      toastError(`Couldn't save your name: ${answer.error}`);
    }
  }, [answer]);

  const shown = saved ?? name;
  // A refused name shows by the field, as the browser's own checks do.
  const refused = useMemo(
    () =>
      answer && !answer.ok && answer.field
        ? {
            errors: { [answer.field]: answer.error },
            values: { name: answer.values.name },
          }
        : undefined,
    [answer],
  );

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
            onClick={() => {
              // The form opens afresh, without the last refusal.
              fetcher.reset();
              setChanging(true);
            }}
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
    <NameForm
      Form={fetcher.Form}
      name={shown}
      refused={refused}
      onSubmit={setSubmitted}
      onCancel={() => setChanging(false)}
    />
  );
}

/** The name field's hint, which an error replaces. */
const nameHint =
  "Your new name shows in the header, and on the Changes you make, from your next sign-in.";

/**
 * The form to change the User's name. The browser checks it as the User
 * leaves it and on Save; the server is the authority, and its refusal of
 * the name shows the same way.
 */
function NameForm({
  Form,
  name,
  refused,
  onSubmit,
  onCancel,
}: {
  /** The name's fetcher's form, which sends it. */
  Form: FetcherWithComponents<unknown>["Form"];
  name: string;
  /** The server's refusal of the name sent, and what was sent. */
  refused: InlineRefusal<NameField> | undefined;
  /** Called with the name sent, trimmed. */
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const checks = useInlineChecks({
    fields: nameFields,
    check: checkName,
    idPrefix: "rename",
    server: refused,
  });
  const { onSubmit: check, ...form } = checks.form;
  return (
    <Form
      method="post"
      aria-label="Change name"
      className="flex max-w-sm flex-col gap-2"
      {...form}
      onSubmit={(event) => {
        check(event);
        if (event.defaultPrevented) return;
        onSubmit(String(new FormData(event.currentTarget).get("name")).trim());
      }}
    >
      <FormField {...checks.field("name")} label="Name" hint={nameHint}>
        {(control) => (
          <Input
            {...control}
            name="name"
            defaultValue={name}
            autoComplete="off-rename-name"
            required
          />
        )}
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" name="intent" value="rename" size="sm">
          {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}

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
  devTenant: "Changing your email is off on this stage.",
  noEmail: "Changing your email is off on this stage.",
  impersonating: "You can't change the email of a User you're signed in as.",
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
