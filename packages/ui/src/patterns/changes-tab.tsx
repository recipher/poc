import { ClockIcon } from "@heroicons/react/20/solid";
import * as React from "react";

import { isCountry } from "../lib/countries";
import { formatDate, isDate } from "../lib/date";
import type { Noun } from "../lib/noun";
import { regionName } from "../lib/regions";
import { CountryWithFlag } from "../components/country-with-flag";
import { Moment } from "../components/moment";
import { Pager, type PagerLinkProps } from "../components/pager";
import { NothingYet } from "./empty-state";

/** `kind` is a string, not the union, so a kind from a newer deploy still shows. */
export interface ChangeEntry {
  id: string;
  kind: string;
  by: { name: string };
  reason?: string;
  subject?: string;
  link?: { label: string; href: string };
  at: Date;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
}

/** A Change may come from another deploy, so `format` should fall back to `rawValue` for values it can't make sense of. */
export interface ChangeField {
  label?: string;
  format?: (value: unknown) => React.ReactNode;
}

export function labelled<K extends string>(
  labels: Record<K, string>,
): Record<K, ChangeField> {
  return Object.fromEntries(
    Object.entries<string>(labels).map(([key, label]) => [key, { label }]),
  ) as Record<K, ChangeField>;
}

export function yesNo(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return rawValue(value);
}

export function countryValue(value: unknown): React.ReactNode {
  return typeof value === "string" && isCountry(value) ? (
    <CountryWithFlag country={value} />
  ) : (
    rawValue(value)
  );
}

export function regionValue(value: unknown): string {
  return typeof value === "string" ? regionName(value) : rawValue(value);
}

export function dateValue(value: unknown): string {
  return typeof value === "string" && isDate(value)
    ? formatDate(value)
    : rawValue(value);
}

export const isOneOf = <T extends string>(
  values: readonly T[],
  value: unknown,
): value is T => (values as readonly unknown[]).includes(value);

const kindLabels: Record<string, string> = {
  added: "Added",
  edited: "Edited",
  archived: "Archived",
  restored: "Restored",
  removed: "Removed",
  started: "History starts here",
};

const noun: Noun = { one: "Change", many: "Changes", a: "a", it: "it" };

const withoutFields = new Set(["archived", "restored"]);

/**
 * A record's History, newest first and paged: who changed what, and when. `fields`
 * gives each field's label and how to show its value, in the order to show them;
 * `labelled`, `yesNo`, `countryValue`, `regionValue` and `dateValue` cover the
 * usual ones. A field it isn't told about shows its raw name and value. What Users
 * write about a record is a Note, not a Change.
 */
export function ChangesTab({
  changes,
  page,
  pages,
  href,
  renderLink,
  fields = {},
  showArchiveFields = false,
}: {
  changes: ChangeEntry[];
  page: number;
  pages: number;
  href: (page: number) => string;
  renderLink: (props: PagerLinkProps) => React.ReactElement;
  fields?: Record<string, ChangeField>;
  showArchiveFields?: boolean;
}) {
  if (changes.length === 0) {
    return <NothingYet icon={ClockIcon} noun={noun} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* One label column for every Change: each one's rows are subgrids. */}
      <ul
        aria-label="Changes"
        className="grid grid-cols-[max-content_1fr] gap-x-6 divide-y"
      >
        {changes.map((change) => (
          <li
            key={change.id}
            className="col-span-full grid grid-cols-subgrid gap-y-2 py-3"
          >
            <div className="col-span-full flex flex-wrap items-baseline justify-between gap-2">
              <header className="flex items-baseline gap-2">
                <span className="font-medium">
                  {kindLabels[change.kind] ?? change.kind}
                </span>
                {change.subject && (
                  <span className="font-medium">{change.subject}</span>
                )}
                <span className="text-sm text-muted-foreground">
                  {change.by.name}
                </span>
                {change.reason && (
                  <span className="text-sm text-muted-foreground before:mr-2 before:content-['·']">
                    {change.reason}
                  </span>
                )}
                {change.link && (
                  <span className="text-sm before:mr-2 before:text-muted-foreground before:content-['·']">
                    {renderLink({
                      href: change.link.href,
                      children: change.link.label,
                    })}
                  </span>
                )}
              </header>
              <Moment
                at={change.at}
                className="text-sm text-muted-foreground"
              />
            </div>
            {(showArchiveFields || !withoutFields.has(change.kind)) && (
              <FieldLines change={change} fields={fields} />
            )}
          </li>
        ))}
      </ul>
      <Pager
        label="Changes pages"
        page={page}
        pages={pages}
        href={href}
        renderLink={renderLink}
      />
    </div>
  );
}

function FieldLines({
  change: { before, after },
  fields,
}: {
  change: ChangeEntry;
  fields: Record<string, ChangeField>;
}) {
  const held = Object.keys(after);
  const keys = [
    ...Object.keys(fields).filter((key) => held.includes(key)),
    ...held.filter((key) => !(key in fields)),
  ];
  if (keys.length === 0) return null;

  const value = (key: string, raw: unknown) =>
    fields[key]?.format ? fields[key].format(raw) : rawValue(raw);

  return (
    <dl
      aria-label="Fields"
      className="col-span-full grid grid-cols-subgrid gap-y-2 text-sm"
    >
      {keys.map((key) => (
        <React.Fragment key={key}>
          <dt className="text-muted-foreground">{fields[key]?.label ?? key}</dt>
          <dd className="flex flex-wrap items-center gap-x-1">
            {before && (
              <>
                {value(key, before[key])}
                {" → "}
              </>
            )}
            {value(key, after[key])}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** A value as it was kept. An empty one is a dash, not "None yet": it may be one taken out. */
export function rawValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}
