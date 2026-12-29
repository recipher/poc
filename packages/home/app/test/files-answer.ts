import type { FilesSummary } from "@poc/tools/files-home";

export const everythingInFiles = {
  counterparty: {
    filesToDownload: 3,
    fileRequests: { count: 2, overdue: 1 },
    copiesToDelete: 1,
  },
  staff: { possibleMistakes: 1, toDo: 5, copiesToDelete: 1 },
} satisfies FilesSummary;

export const nothingInFiles = {
  counterparty: {
    filesToDownload: 0,
    fileRequests: { count: 0, overdue: 0 },
    copiesToDelete: 0,
  },
} satisfies FilesSummary;
