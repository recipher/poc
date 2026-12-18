import { toolKeysMigration } from "@poc/tools/keys";

// The keys Time's Tools that act have done something for (ADR 0094), as
// `@poc/tools` creates the table: `request_leave` adds a call's key in the
// transaction that adds its Time off, so a repeated call adds nothing.
// Expand only (ADR 0012): a new table the old server never reads. `migrate`
// then stops `time_app` changing or deleting a row. It's frozen with the
// vendored snapshot that first applied it: never change it.
export const { up } = toolKeysMigration;
export const down = toolKeysMigration.down!;
