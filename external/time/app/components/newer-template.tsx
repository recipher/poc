import { Button } from "@poc/ui/components/button";
import { useFetcher } from "react-router";

import type { NewerTemplate } from "../data/policy-page.server";
import type { PolicyFormResult } from "../lib/policy-forms";
import { PolicyDifferences } from "./policy-differences";

/** Names in a sentence: "Sickness", "Sickness and Marriage leave". */
const named = new Intl.ListFormat("en-GB");

/**
 * That the template of the Policy `name` has a newer version, and what
 * changed in it (ADR 0120). It never updates the Policy: an Administrator
 * changes that in its grid, then marks the version as dealt with, which
 * hides this until the next.
 */
export function NewerTemplateNote({
  name,
  version,
  since,
  differences,
  words,
  archived,
}: { name: string } & NewerTemplate) {
  const fetcher = useFetcher<PolicyFormResult>();
  const refused =
    fetcher.state === "idle" && fetcher.data && "errors" in fetcher.data
      ? fetcher.data.errors.form
      : undefined;
  return (
    <section
      aria-labelledby="newer-template"
      className="flex max-w-4xl flex-col gap-3 rounded-md border border-amber-300 p-3 text-[13px]"
    >
      <div>
        <h3 id="newer-template" className="text-sm font-medium">
          {name}’s template has a newer version
        </h3>
        <p className="text-muted-foreground">
          {since.dealtWith
            ? `Since version ${since.version} was dealt with, there’s a version ${version}.`
            : `This Policy was adopted from version ${since.version}, and there’s now a version ${version}.`}{" "}
          Nothing in the Policy has changed: make any change it needs yourself,
          then mark this version as dealt with. That hides this for every
          Administrator until the next version.
        </p>
      </div>
      {differences.length === 0 ? (
        <p>None of the settings it suggests differ.</p>
      ) : (
        <PolicyDifferences
          label={`What changed in ${name}’s template`}
          own={`Version ${version}`}
          other={`Version ${since.version}`}
          differences={differences}
        />
      )}
      {archived.length > 0 && (
        <p>
          {named.format(archived)} {archived.length === 1 ? "is" : "are"}{" "}
          Archived, so any change to {archived.length === 1 ? "it" : "them"}{" "}
          isn’t shown.
        </p>
      )}
      {words.map(({ what, added, dropped }) => (
        <div key={what} className="flex flex-col gap-1">
          <h4 className="font-medium">{what}</h4>
          <ul aria-label={what} className="flex list-disc flex-col gap-1 pl-5">
            {[
              ...added.map((one) => ({ ...one, tag: "New" })),
              ...dropped.map((one) => ({ ...one, tag: "No longer" })),
            ].map(({ tag, text, url }) => (
              <li key={`${tag} ${text} ${url}`}>
                <span className="font-medium">{tag}:</span>{" "}
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2"
                  >
                    {text}
                  </a>
                ) : (
                  text
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <fetcher.Form method="post" className="flex flex-col items-start gap-1">
        <input type="hidden" name="intent" value="deal-with-template" />
        <input type="hidden" name="version" value={version} />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={fetcher.state !== "idle"}
        >
          Mark version {version} as dealt with
        </Button>
        {refused && (
          <p role="alert" className="text-sm text-destructive">
            {refused}
          </p>
        )}
      </fetcher.Form>
    </section>
  );
}
