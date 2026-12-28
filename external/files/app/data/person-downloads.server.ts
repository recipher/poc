// Looking up one person's Downloads, across every Transfer, in case their
// account was misused (ADR 0114): an Administrator's alone, which each
// function here asks FGA itself. They're found by an email and read by their
// Auth0 id, which an Email change leaves alone.
import {
  type Author,
  offsetOf,
  pageSize,
  pagesOf,
  type Result,
  shownPage,
} from "@poc/db";
import { toEmailKey } from "@poc/events";
import { type Asker, platform } from "@poc/fga";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CounterpartyType, TransferSide } from "../lib/transfers.ts";
import type { RequestedFrom } from "./downloads.server.ts";

/** One of a person's Downloads. */
export interface PersonDownload {
  id: string;
  at: Date;
  /** The side they acted as. */
  side: TransferSide;
  /** Their email as it was. */
  email: string;
  /** The file's name, or `null` once its Transfer is Erased. */
  file: string | null;
  transfer: {
    id: string;
    /** `null` once it's Erased. */
    title: string | null;
    counterpartyType: CounterpartyType;
  };
  /** Each part `null` when it wasn't known, and once a year has passed. */
  from: RequestedFrom;
}

export interface PersonDownloads {
  /** Whose they are, with their name and email now. */
  person: Author;
  /** Newest first. */
  downloads: PersonDownload[];
  page: number;
  pages: number;
}

export interface PersonDownloadsRequest {
  personId: string;
  /** The first and last days, in UK time, `YYYY-MM-DD`. */
  from?: string;
  to?: string;
  page?: number;
}

const notPermitted = { ok: false, failure: "notPermitted" } as const;

export const isAdministrator = (asker: Asker) =>
  asker.check(platform, "administrator");

/** Everyone Files knows to have had `email`, by name. */
export async function findPeople(
  db: Kysely<DB>,
  asker: Asker,
  email: string,
): Promise<Result<Author[], "notPermitted">> {
  if (!(await isAdministrator(asker))) return notPermitted;
  const key = toEmailKey(email);
  const ids = await db
    .selectFrom("people")
    .select("id")
    .where((eb) =>
      eb.or([
        eb("email", "=", key),
        eb(eb.val(key), "=", eb.fn.any("knownEmails")),
      ]),
    )
    .union(
      db
        .selectFrom("downloads")
        .select("userId as id")
        .where((eb) => eb(eb.fn("lower", ["userEmail"]), "=", key)),
    )
    .execute();
  const people = await Promise.all(ids.map(({ id }) => personNow(db, id)));
  return {
    ok: true,
    value: people
      .filter((person) => person !== undefined)
      .sort((a, b) => a.name.localeCompare(b.name, "en-GB")),
  };
}

/**
 * The person `id` with their name and email now or, if Files holds no row
 * for them, as they were at their last Download.
 */
async function personNow(
  db: Kysely<DB>,
  id: string,
): Promise<Author | undefined> {
  const now = await db
    .selectFrom("people")
    .select(["id", "name", "email"])
    .where("id", "=", id)
    .executeTakeFirst();
  return (
    now ??
    (await db
      .selectFrom("downloads")
      .select(["userId as id", "userName as name", "userEmail as email"])
      .where("userId", "=", id)
      .orderBy("at", "desc")
      .limit(1)
      .executeTakeFirst())
  );
}

/** When the UK's day `date` starts, or the day after it, `days` being 1. */
const ukDayStart = (date: string, days = 0) =>
  sql<Date>`(${date}::date + ${days}::int)::timestamp at time zone 'Europe/London'`;

/** A page of the Downloads of the person `personId`, newest first. */
export async function personDownloads(
  db: Kysely<DB>,
  asker: Asker,
  { personId, from, to, page = 1 }: PersonDownloadsRequest,
): Promise<Result<PersonDownloads | undefined, "notPermitted">> {
  if (!(await isAdministrator(asker))) return notPermitted;
  const person = await personNow(db, personId);
  if (!person) return { ok: true, value: undefined };
  const theirs = db
    .selectFrom("downloads")
    .where("downloads.userId", "=", personId)
    .$if(from !== undefined, (q) =>
      q.where("downloads.at", ">=", ukDayStart(from!)),
    )
    .$if(to !== undefined, (q) =>
      q.where("downloads.at", "<", ukDayStart(to!, 1)),
    );
  const { count } = await theirs
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .executeTakeFirstOrThrow();
  const pages = pagesOf(Number(count), pageSize);
  const shown = shownPage(page, pages);
  const rows = await theirs
    .innerJoin("transferFiles", "transferFiles.id", "downloads.fileId")
    .innerJoin("transfers", "transfers.id", "transferFiles.transferId")
    .select([
      "downloads.id",
      "downloads.at",
      "downloads.side",
      "downloads.userEmail",
      "downloads.networkAddress",
      "downloads.browser",
      "transferFiles.name",
      "transferFiles.transferId",
      "transfers.title",
      "transfers.status",
      "transfers.counterpartyType",
    ])
    .orderBy("downloads.at", "desc")
    .orderBy("downloads.id", "desc")
    .limit(pageSize)
    .offset(offsetOf(shown, pageSize))
    .execute();
  return {
    ok: true,
    value: {
      person,
      downloads: rows.map((row) => {
        const erased = row.status === "erased";
        return {
          id: row.id,
          at: row.at,
          side: row.side,
          email: row.userEmail,
          file: erased ? null : row.name,
          transfer: {
            id: row.transferId,
            title: erased ? null : row.title,
            counterpartyType: row.counterpartyType,
          },
          from: { networkAddress: row.networkAddress, browser: row.browser },
        };
      }),
      page: shown,
      pages,
    },
  };
}
