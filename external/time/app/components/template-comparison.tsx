import type { PolicyPageData } from "../data/policy-page.server";
import { shortDayText } from "../lib/days";
import { PolicyDifferences } from "./policy-differences";
import { TemplateNotes } from "./policy-setup/template-notes";

/**
 * How the Policy `name` differs from its Country's or Region's template (ADR
 * 0120), with the template's sources and what to do for each Worker. It only
 * reads: an Administrator changes the Policy in its grid.
 */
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
      <div>
        <h3 id="policy-template" className="text-sm font-medium">
          {name}’s template
        </h3>
        <p className="text-sm text-muted-foreground">
          The least its law gives, as of {shortDayText(template.lawAsOf)}
          {differences.length === 0
            ? "."
            : ", beside what this Policy comes to with the layers above it. Only what differs shows."}
        </p>
      </div>
      {differences.length === 0 ? (
        <p className="text-sm">Nothing differs from {name}’s template.</p>
      ) : (
        <PolicyDifferences
          label={`How ${name} differs from its template`}
          own={name}
          other={`${name}’s template`}
          differences={differences}
        />
      )}
      <TemplateNotes template={template} comparing />
    </section>
  );
}
