import { historyMigration } from "@poc/history";

// Every Change to Time's own records, its History (ADR 0018), as
// `@poc/history` creates it (ADR 0027), with record kinds `type`, `policy`
// and, later, `time-off`. It's frozen with the vendored snapshot that first
// applied it: never change it.
export const { up } = historyMigration;
export const down = historyMigration.down!;
