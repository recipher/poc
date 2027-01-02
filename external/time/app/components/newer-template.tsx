import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { useFetcher } from "react-router";

import type { NewerTemplate } from "../data/policy-page.server";
import { listed } from "../lib/listed";
import { type PolicyFormResult, refusalOf } from "../lib/policy-forms";
import { PolicyDifferences } from "./policy-differences";
import { atStart, possessive } from "../lib/place-names";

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
    fetcher.state === "idle" ? refusalOf(fetcher.data) : undefined;
  return (
    <Alert
      tone="warning"
      role="region"
      aria-labelledby="newer-template"
      className="max-w-4xl"
    >
      <AlertTitle>
        <h3 id="newer-template">
          {atStart(possessive(name))} template has a newer version
        </h3>
      </AlertTitle>
      <AlertDescription>
        {since.dealtWith
          ? `Since version ${since.version} was dealt with, there’s a version ${version}.`
          : `This Policy was adopted from version ${since.version}, and there’s now a version ${version}.`}{" "}
        Nothing in the Policy has changed: make any change it needs yourself,
        then mark this version as dealt with. That hides this for every
        Administrator until the next version.
      </AlertDescription>
      <div className="col-start-2 mt-2 flex min-w-0 flex-col gap-3">
        {differences.length === 0 ? (
          <p>None of the settings it suggests differ.</p>
        ) : (
          <PolicyDifferences
            label={`What changed in ${possessive(name)} template`}
            own={`Version ${version}`}
            other={`Version ${since.version}`}
            differences={differences}
          />
        )}
        {archived.length > 0 && (
          <p>
            {listed(archived)} {archived.length === 1 ? "is" : "are"} Archived,
            so any change to {archived.length === 1 ? "it" : "them"} isn’t
            shown.
          </p>
        )}
        {words.map(({ what, added, dropped }) => (
          <div key={what} className="flex flex-col gap-1">
            <h4 className="font-medium">{what}</h4>
            <ul
              aria-label={what}
              className="flex list-disc flex-col gap-1 pl-5"
            >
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
          <input type="hidden" name="name" value={name} />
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
            <Alert tone="critical">
              <AlertTitle>{refused}</AlertTitle>
            </Alert>
          )}
        </fetcher.Form>
      </div>
    </Alert>
  );
}
