import * as React from "react";

import { isCountry } from "../lib/countries";
import { formatDate, isDate } from "../lib/date";
import { exactTime, relativeTime } from "../lib/relative-time";
import { CountryWithFlag } from "./country-with-flag";
import { Pager, type PagerLinkProps } from "./pager";

/**
 * One Change in a record's History, as an App's `listChanges` gives it
 * (`@poc/events/server`'s `Change`). `kind` is a string, not the union, so
 * a kind from a newer deploy still shows.
 */
export interface ChangeEntry {
  id: string;
  kind: string;
  by: { name: string };
  /** Why, when the Author alone doesn't say, such as `Email change`. */
  reason?: string;
  /**
   * What the Change is to, when a tab lists several records' Changes, such
   * as `Pay group Monthly` among a Legal Entity's own.
   */
  subject?: string;
  /**
   * Where the Change points, labelled, such as the Superseded version a
   * Pay run's supersession Change replaced: shown after its reason, through
   * the tab's `renderLink`.
   */
  link?: { label: string; href: string };
  at: Date;
  /** The changed fields before: `null` for `added` and `started`. */
  before: Record<string, unknown> | null;
  /** The changed fields after: every field for `added` and `started`. */
  after: Record<string, unknown>;
}

/**
 * How the tab shows one of a record's fields: its `label` (the field's key
 * if none) and `format`, which renders one of its values (the raw value if
 * none). A Change may come from another deploy, so `format` should fall
 * back to `rawValue` for a value it can't make sense of.
 */
export interface ChangeField {
  label?: string;
  format?: (value: unknown) => React.ReactNode;
}

/**
 * Fields labelled `labels`, in their order and shown raw, for an App to
 * spread first and then give some a `format`, which keeps their place.
 */
export function labelled<K extends string>(
  labels: Record<K, string>,
): Record<K, ChangeField> {
  return Object.fromEntries(
    Object.entries<string>(labels).map(([key, label]) => [key, { label }]),
  ) as Record<K, ChangeField>;
}

/** A flag, such as `archived`, as "Yes" or "No"; anything else raw. */
export function yesNo(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return rawValue(value);
}

/** A country's code with its flag and name; anything else raw. */
export function countryValue(value: unknown): React.ReactNode {
  return typeof value === "string" && isCountry(value) ? (
    <CountryWithFlag country={value} />
  ) : (
    rawValue(value)
  );
}

/** A date, such as `2021-03-15`, as `formatDate` writes it; anything else raw. */
export function dateValue(value: unknown): string {
  return typeof value === "string" && isDate(value)
    ? formatDate(value)
    : rawValue(value);
}

/**
 * Whether `value` is one of `values`, such as an App's statuses: for a
 * `format` that shows only the values it knows, and the rest raw.
 */
export const isOneOf = <T extends string>(
  values: readonly T[],
  value: unknown,
): value is T => (values as readonly unknown[]).includes(value);

/** Each kind of Change's label. A kind not here shows as it is. */
const kindLabels: Record<string, string> = {
  added: "Added",
  edited: "Edited",
  archived: "Archived",
  restored: "Restored",
  removed: "Removed",
  started: "History starts here",
};

/**
 * Kinds whose fields say nothing the kind doesn't: no field lines, unless
 * the App asks for them with `showArchiveFields`.
 */
const withoutFields = new Set(["archived", "restored"]);

/**
 * A record's Changes tab: a page of its History, newest first, then the
 * shared Pager, labelled "Changes pages". Each Change shows its kind's label,
 * what it's to if it says (its `subject`, such as a Pay group among a
 * Legal Entity's Changes), its Author's name, its reason if it gives one (an Email change, by
 * System), a link to where it points if it gives one (`link`, through
 * `renderLink`), when it was relative to now (the exact time on hover),
 * and, but for Archive and Restore, a row per field it holds: its label,
 * then *before → after*, or just its value for `added` and `started`. The
 * labels share one column down the page, as on a Details tab, so every
 * Change's values line up.
 *
 * `fields` says how the App shows its fields, in the order to list them. A
 * field it doesn't name, from a newer deploy say, follows them, by its key
 * and raw value. `showArchiveFields` gives Archive and Restore their field
 * rows too, such as *Archived No → Yes*. `href` and `renderLink` are the
 * Pager's: the App's own page param (`changes-page`) and router link, which
 * a Change's `link` renders through too.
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
    return (
      <p className="text-sm text-muted-foreground">No changes recorded yet</p>
    );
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
              <time
                dateTime={change.at.toISOString()}
                title={exactTime(change.at)}
                className="text-sm text-muted-foreground"
                // Relative to now, which moves between server and browser.
                suppressHydrationWarning
              >
                {relativeTime(change.at)}
              </time>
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

/**
 * A Change's fields, a label and value each, on the Changes list's grid:
 * those `fields` names first.
 */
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

/**
 * A value as it's stored: text as it is, nothing as "—", else its JSON.
 * What a field shows without a `format`, and what a `format` falls back to
 * for a value it can't make sense of.
 */
export function rawValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}
