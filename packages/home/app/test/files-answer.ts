// What Files' `GET /home` may answer, of the shape Files answers by: for
// Home's own tests, and for the stand-in Files Home asks in e2e
// (`packages/e2e/stub/files-app.ts`).
import type { FilesSummary } from "@poc/tools/files-home";

/** With something of every kind to say, on both sides. */
export const everythingInFiles = {
  counterparty: {
    filesToDownload: 3,
    fileRequests: { count: 2, overdue: 1 },
    copiesToDelete: 1,
  },
  staff: { possibleMistakes: 1, toDo: 5, copiesToDelete: 1 },
} satisfies FilesSummary;

/** For a Counterparty whom nothing waits for. */
export const nothingInFiles = {
  counterparty: {
    filesToDownload: 0,
    fileRequests: { count: 0, overdue: 0 },
    copiesToDelete: 0,
  },
} satisfies FilesSummary;
