import { historyMigration } from "@poc/history";

// Every Change to Files' own records, its History (ADR 0114), as
// `@poc/history` creates it (ADR 0027), with record kind `transfer`. Frozen
// with the vendored snapshot that first applied it: never change it.
export const { up } = historyMigration;
export const down = historyMigration.down!;
