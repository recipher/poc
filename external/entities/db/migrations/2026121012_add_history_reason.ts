import { historyReasonMigration } from "@poc/history";

// A Change's reason, where its Author alone doesn't say, as `@poc/history`
// adds it: a Milestone set's revert says "Reverted to version 2". Expand
// only (ADR 0012): a server a deploy behind neither writes nor reads it.
// It's frozen with the vendored snapshot that first applied it: never
// change it.
export const { up } = historyReasonMigration;
export const down = historyReasonMigration.down!;
