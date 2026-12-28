// Everything our staff may see, searched and filtered. `entriesOf`
// has already taken out what they may not, so that neither a search, a count
// nor what a column offers can tell of it.
import type { Asker } from "@poc/fga";
import { type Expression, type Kysely, sql, type SqlBool } from "kysely";

import type { DB } from "../../db/types.ts";
import { detailOf } from "../lib/counterparties.ts";
import {
  entryTypes,
  type FilteredColumn,
  type Filters,
  noFilters,
  shownStatuses,
} from "../lib/everything.ts";
import { noLegalEntity } from "../lib/recipient-address.ts";
import {
  entriesOf,
  type EntryPage,
  type NamedEb,
  pageOfEntries,
  seenTeams,
  shows,
  type Teams,
} from "./entries.server.ts";
import { snapshot } from "./snapshot.server.ts";

/** What someone may filter a column by. */
export interface FilterOption {
  value: string;
  label: string;
  /** What tells a Counterparty from its namesakes. */
  detail?: string;
  /** How many the search and the other columns' filters leave it. */
  count: number;
}

export interface Everything extends EntryPage {
  options: Record<FilteredColumn, FilterOption[]>;
}

/** What someone asks to see. */
export interface EverythingAsked {
  filters?: Filters;
  /** Words each found in its title, who it's with or its Legal Entity. */
  words?: string;
  page?: number;
}

const whoKey = sql<string>`counterparty_type || ':' || counterparty_id`;
const legalEntityKey = sql<string>`coalesce(legal_entity_id, ${noLegalEntity})`;

/** Whether an entry has every one of `words`, in no order. */
const matches = (eb: NamedEb, words: string) =>
  eb.and(
    words
      .split(/\s+/)
      .filter(Boolean)
      .map(
        (word) =>
          sql<boolean>`position(lower(${word}::text) in lower(
            concat_ws(chr(10), title, who, legal_name)
          )) > 0`,
      ),
  );

/** Whether an entry passes each column's filter. */
const passes = (
  eb: NamedEb,
  filters: Filters,
): Record<FilteredColumn, Expression<SqlBool>> => ({
  types: filters.types.length ? eb("type", "in", filters.types) : eb.lit(true),
  who: filters.who.length ? eb(whoKey, "in", filters.who) : eb.lit(true),
  legalEntities: filters.legalEntities.length
    ? eb(legalEntityKey, "in", filters.legalEntities)
    : eb.lit(true),
  statuses: filters.statuses.length ? shows(...filters.statuses) : eb.lit(true),
});

/**
 * Page `page` of the Transfers and File requests `asker`'s User may see that
 * `filters` and `words` leave, newest first, and what each column offers.
 */
export async function listEverything(
  db: Kysely<DB>,
  asker: Asker,
  { filters = noFilters, words = "", page = 1 }: EverythingAsked,
): Promise<Everything> {
  const teams = await seenTeams(db, asker);
  return snapshot(db, async (trx) => ({
    ...(await pageOfEntries(
      trx,
      teams,
      (eb) =>
        eb.and([matches(eb, words), ...Object.values(passes(eb, filters))]),
      { page },
    )),
    options: {
      types: inOrder(
        await optionsOf(trx, teams, "types", { filters, words }),
        entryTypes,
      ),
      who: byLabel(await optionsOf(trx, teams, "who", { filters, words })),
      legalEntities: byLabel(
        await optionsOf(trx, teams, "legalEntities", { filters, words }),
      ),
      statuses: inOrder(
        await optionsOf(trx, teams, "statuses", { filters, words }),
        shownStatuses,
      ),
    },
  }));
}

/** What each column's options go by, and are called. */
const optionColumns = {
  types: { value: sql<string>`type`, label: sql<string>`type` },
  who: { value: whoKey, label: sql<string>`who` },
  legalEntities: {
    value: legalEntityKey,
    label: sql<string>`case when legal_entity_id is null then 'None'
      else coalesce(legal_name, legal_entity_id) end`,
  },
  statuses: {
    value: sql<string>`unnest(shown)`,
    label: sql<string>`''`,
  },
} as const;

/**
 * Everything `column` holds in what the User may see, whatever is searched
 * for or filtered, and what's ticked, even if they see nothing with it: that
 * one goes unnamed, as an address may name anyone.
 */
async function optionsOf(
  db: Kysely<DB>,
  teams: Teams,
  column: FilteredColumn,
  { filters, words }: { filters: Filters; words: string },
): Promise<FilterOption[]> {
  const { value, label } = optionColumns[column];
  const rows = await db
    .selectFrom(
      entriesOf(db, teams)
        .select((eb) => {
          const others: Partial<ReturnType<typeof passes>> = passes(
            eb,
            filters,
          );
          delete others[column];
          return [
            value.as("value"),
            label.as("label"),
            "email",
            "account",
            "country",
            eb.and([matches(eb, words), ...Object.values(others)]).as("counts"),
          ];
        })
        .as("held"),
    )
    .select((eb) => [
      "value",
      eb.fn.min("label").as("label"),
      eb.fn.min("email").as("email"),
      eb.fn.min("account").as("account"),
      eb.fn.min("country").as("country"),
      eb.fn.countAll<string>().filterWhere("counts", "=", true).as("count"),
    ])
    .groupBy("value")
    .execute();
  const held = rows.map(({ value, label, count, ...party }) => ({
    value,
    label,
    ...(column === "who" && {
      detail: detailOf({ ...party, country: party.country ?? "" }),
    }),
    count: Number(count),
  }));
  const unseen = filters[column].filter(
    (ticked) => !held.some(({ value }) => value === ticked),
  );
  return [
    ...held,
    ...unseen.map((value) => ({ value, label: "Not found", count: 0 })),
  ];
}

const byLabel = (options: FilterOption[]) =>
  options.sort((a, b) => a.label.localeCompare(b.label));

/** `options` in the order and by the names `labels` gives them. */
const inOrder = (options: FilterOption[], labels: Record<string, string>) =>
  Object.entries(labels).flatMap(([value, label]) =>
    options
      .filter((each) => each.value === value)
      .map((each) => ({ ...each, label })),
  );
