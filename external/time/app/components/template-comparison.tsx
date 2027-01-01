import { Button } from "@poc/ui/components/button";
import { formatDate } from "@poc/ui/lib/date";
import { Link } from "react-router";

import type { PolicyPageData } from "../data/policy-page.server";
import { PolicyDifferences } from "./policy-differences";
import { TemplateNotes } from "./policy-setup/template-notes";
import { atStart, inText, possessive } from "../lib/place-names";
import { templateHref } from "../lib/template-table";

export function TemplateComparison({
  name,
  template,
  differences,
}: { name: string } & NonNullable<PolicyPageData["comparison"]>) {
  return (
    <section
      aria-labelledby="policy-template"
      className="flex max-w-4xl flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="policy-template" className="text-sm font-medium">
            {atStart(possessive(name))} template
          </h3>
          <p className="text-sm text-muted-foreground">
            The least its law gives, as of {formatDate(template.lawAsOf)}
            {differences.length === 0
              ? "."
              : ", beside what this Policy comes to with the layers above it. Only what differs shows."}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={templateHref(template)}>Read the whole template</Link>
        </Button>
      </div>
      {differences.length === 0 ? (
        <p className="text-sm">
          Nothing differs from {possessive(name)} template.
        </p>
      ) : (
        <PolicyDifferences
          label={`How ${inText(name)} differs from its template`}
          own={name}
          other={`${atStart(possessive(name))} template`}
          differences={differences}
        />
      )}
      <TemplateNotes template={template} comparing />
    </section>
  );
}
