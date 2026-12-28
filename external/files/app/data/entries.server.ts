// Transfers and File requests as one list, for our staff: what each may see
// of them, whatever asks. What's hidden is taken out here, before anything
// searches, filters or counts, so that none of those can tell of it.
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import type { Asker } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import {
  type Expression,
  type ExpressionBuilder,
  type Kysely,
  sql,
  type SqlBool,
} from "kysely";

import type { DB } from "../../db/types.ts";
import type { EntryType, ShownStatus } from "../lib/everything.ts";
import { type FileKind, ukDateOf } from "../lib/file-kinds.ts";
import type { CounterpartyRef, CounterpartyType } from "../lib/transfers.ts";
import { isAnswered } from "./answers.server.ts";
import { counterparties } from "./connected.server.ts";
import { fileRequestRows } from "./file-requests.server.ts";
import { type Named, transferRows } from "./transfer-reads.server.ts";
import { hiddenFrom, reported, seenBy } from "./visibility.server.ts";

/** A Transfer or File request, as a list shows it. */
export interface Entry {
  kind: "transfer" | "request";
  id: string;
  type: EntryType;
  /** `null` once it's hidden from the User, or Erased. */
  title: string | null;
  /** The File kinds sent, one for each file, or asked for. */
  kinds: FileKind[];
  /** What its badges say, its status first. */
  shown: ShownStatus[];
  counterparty: CounterpartyRef & { name: string };
  legalEntity: Named | null;
  /** When it was sent, or asked. */
  at: Date;
  /** The last day it can be downloaded, or it's due, `YYYY-MM-DD`. */
  lastDay: string | null;
}

export interface EntryPage {
  entries: Entry[];
  /** How many there are on every page. */
  found: number;
  page: number;
  pages: number;
}

/** Whose Operations teams' entries: `"all"` for an Administrator's. */
export type Teams = "all" | readonly string[];

/** The teams whose entries `asker`'s User may see. */
export const seenTeams = (db: Kysely<DB>, asker: Asker): Promise<Teams> =>
  asker.listViewable("operations_team", listCache(db));

/**
 * The teams `asker`'s User is a member of, Archived ones included, whether or
 * not they're an Administrator.
 */
export const memberTeams = (db: Kysely<DB>, asker: Asker): Promise<Teams> =>
  asker.listHeld("operations_team", "can_exchange_files", listCache(db));

/** One row of `entriesOf`. */
export interface EntryRow {
  kind: Entry["kind"];
  id: string;
  type: EntryType;
  title: string | null;
  kinds: FileKind[];
  shown: ShownStatus[];
  counterpartyType: CounterpartyType;
  counterpartyId: string;
  legalEntityId: string | null;
  legalName: string | null;
  at: Date;
  lastDay: string | null;
}

/** A row of `namedEntries`: one with its Counterparty as its Copy has it. */
interface NamedRow extends EntryRow {
  who: string;
  email: string | null;
  account: string | null;
  country: string | null;
}

export type NamedEb = ExpressionBuilder<{ entry: NamedRow }, "entry">;

const transfersOf = (db: Kysely<DB>, teams: Teams) =>
  db
    .selectFrom(
      transferRows(db)
        .select((eb) => [
          (teams === "all"
            ? eb.lit(false)
            : hiddenFrom("operations_team")(eb)
          ).as("hidden"),
          reported(eb).as("reported"),
          // Its receiving side isn't told, as it says why it was recalled.
          (teams === "all"
            ? eb("transfers.misdeliveryAt", "is not", null)
            : eb.and([
                eb("transfers.misdeliveryAt", "is not", null),
                eb("transfers.direction", "=", "out"),
              ])
          ).as("misdelivery"),
        ])
        // Nobody on our side learns of one sent to us until it's Available,
        // or Refused.
        .$if(teams !== "all", (q) => q.where(seenBy("operations_team")))
        .as("transfer"),
    )
    .$if(teams !== "all", (q) =>
      q.where("teamId", "in", teams.length ? [...teams] : [""]),
    )
    .select([
      sql`'transfer'`.as("kind"),
      "transfer.id",
      sql`case direction when 'in' then 'received' else 'sent' end`.as("type"),
      sql`case when hidden or status = 'erased' then null else title end`.as(
        "title",
      ),
      sql`array(
        select kind from transfer_files
        where transfer_id = transfer.id order by position
      )`.as("kinds"),
      sql`array[
        case when status = 'available' and reported then 'reported'
          when status = 'available' and collected then 'collected'
          else status end
      ] || case when status <> 'available' and reported
        then array['reported'] else '{}' end
      || case when misdelivery then array['misdelivery'] else '{}' end
      || case when team_id is null and legal_entity_id is null
        then array['needs_team'] else '{}' end`.as("shown"),
      "counterpartyType",
      "counterpartyId",
      "legalEntityId",
      "legalName",
      "sentAt as at",
      "expiresOn as lastDay",
    ])
    .$castTo<EntryRow>();

const fileRequestsOf = (db: Kysely<DB>, teams: Teams) =>
  db
    .selectFrom(
      fileRequestRows(db)
        .select((eb) =>
          isAnswered(teams === "all" ? "administrator" : "operations_team")(
            eb,
          ).as("answered"),
        )
        .as("request"),
    )
    .$if(teams !== "all", (q) =>
      q.where("teamId", "in", teams.length ? [...teams] : [""]),
    )
    .select([
      sql`'request'`.as("kind"),
      "request.id",
      sql`'asked'`.as("type"),
      "title",
      "kinds",
      // `isOverdue`, for a query.
      sql`array[
        case when status = 'open' and due_on < ${ukDateOf(new Date())}::date
          then 'overdue' else status end
      ] || case when status = 'open' and answered
        then array['answered'] else '{}' end`.as("shown"),
      "counterpartyType",
      "counterpartyId",
      "legalEntityId",
      "legalName",
      "askedAt as at",
      "dueOn as lastDay",
    ])
    .$castTo<EntryRow>();

/**
 * Every Transfer and File request of `teams`, as `entry`, as its members may
 * see them, or an Administrator for `"all"`.
 */
export const entriesOf = (db: Kysely<DB>, teams: Teams) =>
  db.selectFrom(
    db
      .selectFrom(
        transfersOf(db, teams)
          .unionAll(fileRequestsOf(db, teams))
          .as("exchanged"),
      )
      // A Copy may not have arrived yet: its id stands in for its name.
      .leftJoin(counterparties(db).as("party"), (join) =>
        join
          .onRef("party.type", "=", "exchanged.counterpartyType")
          .onRef("party.id", "=", "exchanged.counterpartyId"),
      )
      .selectAll("exchanged")
      .select((eb) => [
        eb.fn.coalesce("party.name", "exchanged.counterpartyId").as("who"),
        "party.email",
        "party.account",
        "party.country",
      ])
      .as("entry"),
  );

/** Which entries, of those someone may see. */
export type Which = (eb: NamedEb) => Expression<SqlBool>;

/** How they're ordered: newest first, or by what's due or waited longest. */
const orders = {
  newest: sql`at desc, id desc`,
  oldest: sql`at, id`,
  soonest: sql`last_day asc nulls last, at, id`,
} as const;

/** Page `page` of the entries of `teams` that `which` says. */
export async function pageOfEntries(
  db: Kysely<DB>,
  teams: Teams,
  which: Which,
  { page, order = "newest" }: { page: number; order?: keyof typeof orders },
): Promise<EntryPage> {
  const asked = entriesOf(db, teams).where(which);
  const { count } = await asked
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .executeTakeFirstOrThrow();
  const found = Number(count);
  const pages = pagesOf(found, pageSize);
  const shown = shownPage(page, pages);
  const rows =
    found === 0
      ? []
      : await asked
          .selectAll()
          .orderBy(orders[order])
          .limit(pageSize)
          .offset(offsetOf(shown, pageSize))
          .execute();
  return { entries: rows.map(entryOf), found, page: shown, pages };
}

const entryOf = (row: NamedRow): Entry => ({
  kind: row.kind,
  id: row.id,
  type: row.type,
  title: row.title,
  kinds: row.kinds,
  shown: row.shown,
  counterparty: {
    type: row.counterpartyType,
    id: row.counterpartyId,
    name: row.who,
  },
  legalEntity:
    row.legalEntityId === null
      ? null
      : { id: row.legalEntityId, name: row.legalName ?? row.legalEntityId },
  at: row.at,
  lastDay: row.lastDay,
});

/** Whether an entry's badges say any of `statuses`. */
export const shows = (...statuses: ShownStatus[]) =>
  sql<boolean>`shown && ${statuses}::text[]`;
