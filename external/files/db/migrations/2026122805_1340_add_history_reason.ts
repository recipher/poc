import { historyReasonMigration } from "@poc/history";

// A Change's reason, where its Author alone doesn't say. Expand only (ADR
// 0012). Frozen, as the History migration before it is.
export const { up } = historyReasonMigration;
export const down = historyReasonMigration.down!;
