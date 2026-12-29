/**
 * PROTOTYPE, throwaway (#1441). Variant D, "A's list, B's table": variant A's
 * place and list, and on a template's page variant B's table of Types, a
 * Region's beside its Country's. On a phone the Country's column folds into
 * the Region's.
 */
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { Link } from "react-router";

import { shortDayText } from "../../lib/days";
import { inText, possessive } from "../../lib/place-names";
import { AmberNote } from "../policy-dialogs/dialog-parts";
import { type Read, templatePath, type TypeSaid } from "./model";
import {
  Bullets,
  GradeBadge,
  Parts,
  PolicyAction,
  Sources,
  usePrototype,
} from "./shared";
import { Heading, VariantA } from "./variant-a";

const cell = "border-b border-l px-3 py-2.5 align-top";
const rowHeading =
  "w-28 border-b py-2.5 pr-3 text-left align-top font-medium sm:w-40";

function TypeRow({
  type: { name, summary, about, parts },
  theirs,
  template: { above, noun },
}: {
  type: TypeSaid;
  /** What its Country's template says of the Type, for a Region's. */
  theirs: string | undefined;
  template: Read;
}) {
  const [open, setOpen] = useState(false);
  return (
    <tr>
      <th scope="row" className={rowHeading}>
        {name}
      </th>
      {above && (
        <td className={cn(cell, "hidden sm:table-cell")}>
          {!theirs ? (
            <span className="text-muted-foreground">Not set</span>
          ) : summary ? (
            <s className="text-muted-foreground/70">
              <span className="sr-only">Replaced: </span>
              {theirs}
            </s>
          ) : (
            theirs
          )}
        </td>
      )}
      <td className={cn(cell, "bg-primary/5")}>
        {summary ? (
          <>
            <span className="font-medium">{summary}</span>
            {above && theirs && (
              <span className="block text-xs text-muted-foreground sm:hidden">
                Replaces {possessive(above.row.name)} {theirs}
              </span>
            )}
            {about && <p className="mt-1 text-[13px]">{about}</p>}
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "Hide" : "Show"} all settings of ${name}`}
              className="mt-1 text-xs text-muted-foreground underline underline-offset-2"
              onClick={() => setOpen(!open)}
            >
              {open ? "Hide settings" : `All ${parts.length} settings`}
            </button>
            {open && (
              <Parts
                parts={parts}
                className="mt-2 grid-cols-1 gap-y-0.5 sm:grid-cols-[8.5rem_1fr] sm:gap-y-1"
              />
            )}
          </>
        ) : (
          <span className="text-muted-foreground">
            {above
              ? `Left as it is: the ${noun.toLowerCase()}’s law adds nothing`
              : "Not set: the law gives none"}
            {above && theirs && (
              <span className="block text-xs sm:hidden">
                {above.row.name}: {theirs}
              </span>
            )}
          </span>
        )}
      </td>
    </tr>
  );
}

function TypesTable({ template }: { template: Read }) {
  const { row, types, own, above } = template;
  return (
    <table
      aria-label={`What ${possessive(row.name)} template sets`}
      className="w-full border-separate border-spacing-0 text-sm"
    >
      {/* A Country's has one column, which its page's heading names. */}
      <thead className={above ? undefined : "sr-only"}>
        <tr className="text-left">
          <th scope="col" className="border-b">
            <span className="sr-only">Setting</span>
          </th>
          {above && (
            <th
              scope="col"
              className={cn(cell, "hidden w-44 font-medium sm:table-cell")}
            >
              {above.row.name}
            </th>
          )}
          <th scope="col" className={cn(cell, "bg-primary/5 font-medium")}>
            {row.name}
          </th>
        </tr>
      </thead>
      <tbody>
        {own.map(({ what, text }) => (
          <tr key={what}>
            <th scope="row" className={rowHeading}>
              {what}
            </th>
            {above && (
              <td className={cn(cell, "hidden sm:table-cell")}>
                {above.own.find((one) => one.what === what)?.text ?? "Not set"}
              </td>
            )}
            <td className={cn(cell, "bg-primary/5")}>{text}</td>
          </tr>
        ))}
        {types.map((type) => (
          <TypeRow
            key={type.key}
            type={type}
            theirs={above?.types.find((one) => one.key === type.key)?.summary}
            template={template}
          />
        ))}
      </tbody>
    </table>
  );
}

export function TemplatePage({
  template,
  sourcesBeside = false,
}: {
  template: Read;
  /** Whether a wide screen has the sources beside the rest, as variant E's does. */
  sourcesBeside?: boolean;
}) {
  const { to } = usePrototype();
  const { row, adoptable, above, noun } = template;
  const workaround = adoptable.grade === "workaround";
  const [first, ...rest] = adoptable.cannotHold;
  const cannotHold = workaround ? rest : adoptable.cannotHold;
  return (
    <article
      className={cn(
        "flex flex-col gap-7 pb-16",
        sourcesBeside
          ? "xl:grid xl:grid-cols-[minmax(0,56rem)_minmax(0,22rem)] xl:gap-10"
          : "max-w-4xl",
      )}
    >
      <div className="flex max-w-4xl min-w-0 flex-col gap-7">
        <header className="flex flex-col gap-3">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
            <div>
              <h2 className="text-lg font-semibold">
                {row.name}
                <span className="font-normal text-muted-foreground">
                  {" "}
                  template
                </span>
              </h2>
              <p className="text-sm text-muted-foreground">
                {above ? (
                  <>
                    What the {noun.toLowerCase()}’s law adds to{" "}
                    <Link
                      className="underline"
                      to={to(templatePath(above.row))}
                    >
                      {possessive(above.row.name)} template
                    </Link>
                  </>
                ) : (
                  "The least its law gives"
                )}
                , as of {shortDayText(adoptable.lawAsOf)}. Version{" "}
                {adoptable.version}.
              </p>
            </div>
            <PolicyAction template={template} />
          </div>
          <AmberNote>
            Nobody has reviewed this legally. It’s our own reading of the
            sources given, and leaves out collective agreements and pay.
          </AmberNote>
          <div className="flex items-start gap-2 text-sm">
            <GradeBadge grade={adoptable.grade} className="mt-0.5" />
            <p>
              {workaround
                ? first
                : "It holds the law’s main rules for a full-time Worker."}
            </p>
          </div>
        </header>
        <section className="flex flex-col gap-2">
          {above && (
            <p className="text-sm text-muted-foreground">
              A Type it sets replaces all that {inText(above.row.name)} says of
              it. The rest stays as {inText(above.row.name)} has it.
            </p>
          )}
          <TypesTable template={template} />
        </section>
        {adoptable.forEachWorker.length > 0 && (
          <section className="flex flex-col gap-3">
            <Heading>What to do for each Worker</Heading>
            <Bullets items={adoptable.forEachWorker} />
          </section>
        )}
        {cannotHold.length > 0 && (
          <section className="flex flex-col gap-3">
            <Heading>
              What {workaround ? "else " : ""}the Policy can’t hold
            </Heading>
            <Bullets items={cannotHold} />
          </section>
        )}
      </div>
      <section
        aria-label="Sources"
        className={cn(
          "flex max-w-4xl flex-col gap-3",
          sourcesBeside &&
            "xl:sticky xl:top-6 xl:max-h-[calc(100svh-3rem)] xl:self-start xl:overflow-y-auto",
        )}
      >
        <Heading>Sources</Heading>
        <Sources sources={adoptable.sources} />
      </section>
    </article>
  );
}

export function VariantD(props: {
  template: Read | undefined;
  onTemplates: boolean;
}) {
  return <VariantA {...props} page={TemplatePage} />;
}
