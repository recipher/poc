import { historyReasonMigration } from "@poc/history";

// A Change's reason, where its Author alone doesn't say, such as the
// Schedule version a supersession by System moved a Pay run to. Expand
// only (ADR 0012). It runs whatever the vendored `@poc/history` holds, so
// it isn't frozen here: `@poc/history` keeps it frozen, never changing an
// applied migration.
export const { up } = historyReasonMigration;
export const down = historyReasonMigration.down!;
