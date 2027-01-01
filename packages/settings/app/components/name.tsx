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

const renameRefusals: Record<
  Exclude<RenameRefusal, "empty"> | "failed",
  string
> = {
  impersonating: "You can't change the name of a User you're signed in as.",
  notSetUp: messages.renameNotSetUp,
  failed: messages.failed,
};

/** Keeps the saved name in local state because the Session only updates on next sign-in. */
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

  if (answer !== answered) {
    setAnswered(answer);
    if (answer?.ok) {
      setSaved(submitted);
      setChanging(false);
    }
  }

  useEffect(() => {
    if (!answer) return;
    if (answer.ok) {
      toastSuccess("Saved your name. It shows from your next sign-in.");
    } else if (answer.failure !== "empty") {
      toastError(`Couldn't save your name: ${renameRefusals[answer.failure]}`);
    }
  }, [answer]);

  const shown = saved ?? name;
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
              fetcher.reset();
              setChanging(true);
            }}
          >
            Change
          </Button>
        </div>
        {impersonating && (
          <p className="text-xs text-muted-foreground">
            You can’t change {shown}’s name while you’re signed in as them.
          </p>
        )}
      </div>
    );
  }

  return (
    <NameForm
      Form={fetcher.Form}
      name={shown}
      saving={fetcher.state !== "idle"}
      refused={refused}
      onSubmit={setSubmitted}
      onCancel={() => setChanging(false)}
    />
  );
}

const nameHint =
  "Your new name shows in the header, and on the Changes you make, from your next sign-in.";

function NameForm({
  Form,
  name,
  saving,
  refused,
  onSubmit,
  onCancel,
}: {
  Form: FetcherWithComponents<unknown>["Form"];
  name: string;
  saving: boolean;
  refused: InlineRefusal<NameField> | undefined;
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
        <Button
          type="submit"
          name="intent"
          value="rename"
          size="sm"
          disabled={saving}
        >
          {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}
