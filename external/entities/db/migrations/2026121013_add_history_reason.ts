import { historyReasonMigration } from "@poc/history";

// A Change's reason, where its Author alone doesn't say, as `@poc/history`
// adds it: a Milestone set's revert says "Reverted to version 2". Expand
// only (ADR 0012): a server a deploy behind neither writes nor reads it.
// It runs whatever the vendored `@poc/history` holds, so it isn't frozen
// here: `@poc/history` keeps it frozen, never changing an applied migration.
export const { up } = historyReasonMigration;
export const down = historyReasonMigration.down!;
