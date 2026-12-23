import { historyRemovedKindMigration } from "@poc/history";

// A `removed` Change, to a Milestone a later Schedule version drops from
// its Pay run, kept and never deleted. Expand only (ADR 0012): it widens
// the check on `kind`. It runs whatever the vendored `@poc/history` holds,
// so it isn't frozen here: `@poc/history` keeps it frozen, never changing
// an applied migration.
export const { up } = historyRemovedKindMigration;
export const down = historyRemovedKindMigration.down!;
