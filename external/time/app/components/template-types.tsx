import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import type { TemplatePageData } from "../data/templates-page.server";
import type { TemplateRead, TypeRead } from "../lib/country-templates/reading";
import { possessive } from "../lib/place-names";

const cell = "border-b border-l px-3 py-2.5 align-top";
const rowHeading =
  "w-28 border-b py-2.5 pr-3 text-left align-top font-medium sm:w-40";
/** The Country's column, folded into the Region's where there's no room for both. */
const theirsColumn = cn(cell, "hidden sm:table-cell");

/** Every setting of a Type, opened and closed. */
function Settings({ name, settings }: Pick<TypeRead, "name" | "settings">) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        className="mt-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide settings" : `All ${settings.length} settings`}{" "}
        <span className="sr-only">of {name}</span>
      </button>
      {open && (
        <dl className="mt-2 grid gap-x-3 gap-y-0.5 text-[13px] sm:grid-cols-[8.5rem_1fr] sm:gap-y-1">
          {settings.map(({ part, lines }) => (
            <div key={part} className="contents">
              <dt className="text-muted-foreground">{part}</dt>
              <dd>
                {lines.map((line, index) => (
                  <span key={index} className="block">
                    {line}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

/** What a template says of a Type, beside its Country's for a Region's. */
function TypeRow({
  type: { name, figure, about, settings },
  theirs,
  above,
  noun,
}: {
  type: TypeRead;
  /** Its Country's figure, or null where that sets nothing either. */
  theirs: string | null;
} & Pick<TemplatePageData, "above" | "noun">) {
  return (
    <tr>
      <th scope="row" className={rowHeading}>
        {name}
      </th>
      {above && (
        <td className={theirsColumn}>
          {theirs === null ? (
            <span className="text-muted-foreground">Not set</span>
          ) : figure === null ? (
            theirs
          ) : (
            <s className="text-muted-foreground">
              <span className="sr-only">Replaced: </span>
              {theirs}
            </s>
          )}
        </td>
      )}
      <td className={cn(cell, "bg-primary/5")}>
        {figure === null ? (
          <span className="text-muted-foreground">
            {above
              ? `Left as it is: the ${noun.toLowerCase()}’s law adds nothing`
              : "Not set: the law gives none"}
          </span>
        ) : (
          <span className="font-medium">{figure}</span>
        )}
        {above && theirs !== null && (
          <span className="block text-xs text-muted-foreground sm:hidden">
            {figure === null
              ? `${above.name}: ${theirs}`
              : `Replaces ${possessive(above.name)} ${theirs}`}
          </span>
        )}
        {about && <p className="mt-1 text-[13px]">{about}</p>}
        {figure !== null && <Settings name={name} settings={settings} />}
      </td>
    </tr>
  );
}

/**
 * What a template sets: the Policy's own settings, then each Type's figure,
 * what to know of it and every setting. A Region's has its Country's figures
 * beside it, struck through where it replaces them.
 */
export function TemplateTypes({
  name,
  noun,
  above,
  template,
}: Pick<TemplatePageData, "name" | "noun" | "above"> & {
  template: TemplateRead;
}) {
  return (
    <table
      aria-label={`What ${possessive(name)} template sets`}
      className="w-full border-separate border-spacing-0 text-sm wrap-anywhere"
    >
      {/* A Country's has one column, which its page's heading names. */}
      <thead className={above ? undefined : "sr-only"}>
        <tr className="text-left">
          <th scope="col" className="border-b">
            <span className="sr-only">Setting</span>
          </th>
          {above && (
            <th scope="col" className={cn(theirsColumn, "w-44 font-medium")}>
              {above.name}
            </th>
          )}
          <th scope="col" className={cn(cell, "bg-primary/5 font-medium")}>
            {name}
          </th>
        </tr>
      </thead>
      <tbody>
        {template.own.map(({ what, text }) => (
          <tr key={what}>
            <th scope="row" className={rowHeading}>
              {what}
            </th>
            {above && <td className={theirsColumn} />}
            <td className={cn(cell, "bg-primary/5")}>{text}</td>
          </tr>
        ))}
        {template.types.map((type) => (
          <TypeRow
            key={type.key}
            type={type}
            theirs={
              above?.types.find(({ key }) => key === type.key)?.figure ?? null
            }
            noun={noun}
            {...(above && { above })}
          />
        ))}
      </tbody>
    </table>
  );
}
