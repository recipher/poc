import { historyMigration } from "@poc/history";

// Every Change to a Legal Entity, its History (ADR 0018), as `@poc/history`
// creates it (ADR 0027), with record kind `legal-entity`. It's frozen with
// the vendored snapshot that first applied it: never change it.
export const { up } = historyMigration;
export const down = historyMigration.down!;
