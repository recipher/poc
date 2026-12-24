import { historyRemovedKindMigration } from "@poc/history";

// A Removed Change, as a Carry-over's History ends with when a corrected
// Start date opens its Leave year again (ADR 0104). Expand only (ADR 0012).
// `@poc/history` keeps it frozen, as it does the reason's.
export const { up } = historyRemovedKindMigration;
export const down = historyRemovedKindMigration.down!;
