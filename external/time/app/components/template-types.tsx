import { DetailList } from "@poc/ui/components/detail-list";
import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import type { TemplatePageData } from "../data/templates-page.server";
import type { TemplateRead, TypeRead } from "../lib/country-templates/reading";
import { possessive } from "../lib/place-names";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";

const cell = "border-b border-l px-3 py-2.5";
const rowHeading = "w-28 border-b py-2.5 pr-3 sm:w-40";
const theirsColumn = cn(cell, "hidden sm:table-cell");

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
        <div className="mt-2">
          <DetailList
            details={settings.map(({ part, lines }) => ({
              label: part,
              value: lines.map((line, index) => (
                <span key={index} className="block">
                  {line}
                </span>
              )),
            }))}
          />
        </div>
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
    <PlainRow>
      <PlainHead scope="row" className={rowHeading}>
        {name}
      </PlainHead>
      {above && (
        <PlainCell className={theirsColumn}>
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
        </PlainCell>
      )}
      <PlainCell className={cn(cell, "bg-primary/5")}>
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
        {about && <p className="mt-1">{about}</p>}
        {figure !== null && <Settings name={name} settings={settings} />}
      </PlainCell>
    </PlainRow>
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
    <Table
      aria-label={`What ${possessive(name)} template sets`}
      className="border-separate border-spacing-0 wrap-anywhere"
    >
      {/* A Country's has one column, which its page's heading names. */}
      <TableHeader className={above ? undefined : "sr-only"}>
        <PlainRow>
          <PlainHead scope="col" className="border-b">
            <span className="sr-only">Setting</span>
          </PlainHead>
          {above && (
            <PlainHead scope="col" className={cn(theirsColumn, "w-44")}>
              {above.name}
            </PlainHead>
          )}
          <PlainHead scope="col" className={cn(cell, "bg-primary/5")}>
            {name}
          </PlainHead>
        </PlainRow>
      </TableHeader>
      <TableBody>
        {template.own.map(({ what, text }) => (
          <PlainRow key={what}>
            <PlainHead scope="row" className={rowHeading}>
              {what}
            </PlainHead>
            {above && <PlainCell className={theirsColumn} />}
            <PlainCell className={cn(cell, "bg-primary/5")}>{text}</PlainCell>
          </PlainRow>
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
      </TableBody>
    </Table>
  );
}
