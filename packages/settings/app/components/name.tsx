import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useEffect, useMemo, useState } from "react";
import { type FetcherWithComponents, useFetcher } from "react-router";

import type { RenameRefusal } from "../data/settings.server";
import {
  checkName,
  infoMessages,
  nameFields,
  type NameField,
} from "../lib/info-checks";
import { messages } from "../lib/messages";
import type { action } from "../routes/info";

import type { InlineRefusal } from "./inline-refusal";

/** Why a name wasn't saved, in words, but an empty one's, which shows by the field. */
const renameRefusals: Record<
  Exclude<RenameRefusal, "empty"> | "failed",
  string
> = {
  impersonating: "You can't change the name of a User you're signed in as.",
  notSetUp: messages.renameNotSetUp,
  failed: messages.failed,
};

/**
 * The User's name, and Change, which opens a form to change it. Once saved,
 * it shows the name saved, which the Session (and so the loader) has only
 * from the User's next sign-in. During an Impersonation, Change is
 * disabled, with a note.
 */
export function Name({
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
    } else if (answer.failure !== "empty") {
      toastError(`Couldn't save your name: ${renameRefusals[answer.failure]}`);
    }
  }, [answer]);

  const shown = saved ?? name;
  // A refused name shows by the field, as the browser's own checks do.
  const refused = useMemo(
    () =>
      answer && !answer.ok && answer.failure === "empty"
        ? {
            errors: { name: infoMessages.name },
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
