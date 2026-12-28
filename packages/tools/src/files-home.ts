// What Files' `GET /home` answers, and Home reads: Files' types and Home's
// check are both this. Each side may run it a deploy behind the other, so
// change it by expand and contract (ADR 0024), as `time-home.ts` says.
//
// Numbers alone: never a title, a File kind or a name (ADR 0108).
import { z } from "zod";

const count = z.int().nonnegative();

const counterpartySummary = z.object({
  /** Files their side may download now, and nobody on it has. */
  filesToDownload: count,
  /** Open File requests that nothing sent answers yet. */
  fileRequests: z.object({
    count,
    /** How many of them are past their due date. */
    overdue: count,
  }),
  /** Misdeliveries the User has yet to confirm they deleted their copies of. */
  copiesToDelete: count,
});

const staffSummary = z.object({
  /** The possible mistakes on their To do. */
  possibleMistakes: count,
  /** Everything else on it. */
  toDo: count,
  /** As a Counterparty's, but of what was sent to our side. */
  copiesToDelete: count,
});

/**
 * Files' whole answer, each part there only for a User on that side:
 * `counterparty`, of every Counterparty they exchange files for, and `staff`,
 * of their Operations teams, or for an Administrator.
 */
export const filesSummary = z.object({
  counterparty: counterpartySummary.optional(),
  staff: staffSummary.optional(),
});

export type FilesSummary = z.infer<typeof filesSummary>;
