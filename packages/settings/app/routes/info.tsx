import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect, useId, useState } from "react";
import { data, useFetcher } from "react-router";

import { settingsDataContext } from "../data/settings.server";

import type { Route } from "./+types/info";

export async function loader({ context }: Route.LoaderArgs) {
  const settings = context.get(settingsDataContext);
  return { me: await settings.me(), impersonating: settings.impersonating };
}

/** Changes the User's name, as the form's `intent` says. */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  if (form.get("intent") !== "rename") throw data(null, { status: 400 });
  return context.get(settingsDataContext).rename(String(form.get("name")));
}

/**
 * My Information: the User's name, which they can change, and email (the
 * Impersonated User's during an Impersonation).
 */
export default function Info({ loaderData }: Route.ComponentProps) {
  const { me, impersonating } = loaderData;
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
        <dd>{me.email}</dd>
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
  const [changing, setChanging] = useState(false);
  const [submitted, setSubmitted] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [answered, setAnswered] = useState(fetcher.data);
  const field = useId();

  // A save closes the form, showing the name saved. Done while rendering,
  // once for each answer, rather than in an effect.
  if (fetcher.data !== answered) {
    setAnswered(fetcher.data);
    if (fetcher.data?.ok) {
      setSaved(submitted);
      setChanging(false);
    }
  }

  // Each answer shows its toast once.
  useEffect(() => {
    if (!fetcher.data) return;
    if (fetcher.data.ok) {
      toastSuccess("Saved your name. It shows from your next sign-in.");
    } else {
      toastError(`Couldn't save your name: ${fetcher.data.error}`);
    }
  }, [fetcher.data]);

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
