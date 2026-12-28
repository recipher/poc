// What a Transfer's receiving side has said of it, "This isn't for us", and
// how its sending side answered, each as it was at the time (ADR 0115).
import type { Author } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ReportAnswer } from "../lib/mistakes.ts";

/** One time its receiving side said a Transfer isn't for them. */
export interface Report {
  id: string;
  /** Who, as they were then. */
  by: Author;
  at: Date;
  note: string | null;
  /** What its sending side said, if it has. */
  answer: {
    said: ReportAnswer;
    by: Author;
    at: Date;
    note: string | null;
  } | null;
}

/** Each of the Transfers `ids`' reports, newest first, by the Transfer's id. */
export async function reportsOf(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, Report[]>> {
  const reports = new Map<string, Report[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return reports;
  const rows = await db
    .selectFrom("transferReports")
    .selectAll()
    .where("transferId", "in", ids)
    .orderBy("reportedAt", "desc")
    .orderBy("id", "desc")
    .execute();
  for (const { transferId, ...row } of rows) {
    reports.get(transferId)!.push({
      id: row.id,
      by: row.reportedBy,
      at: row.reportedAt,
      note: row.note,
      answer: row.answer && {
        said: row.answer,
        by: row.answeredBy!,
        at: row.answeredAt!,
        note: row.answerNote,
      },
    });
  }
  return reports;
}
