// Sets the suite's FGA store up before `playwright test`, through the
// vendored `@poc/fga` (ADR 0036): starts the local OpenFGA (and Postgres) if
// they aren't running, makes the `expenses-e2e` store up to date with the
// platform's model, empties it and seeds it, with alice its only
// Administrator, then writes its ids for Playwright's config. Playwright starts its
// web servers before any global setup, and Expenses needs the store's id when
// it starts. Runs under `tsx`.
//
//   tsx e2e/fga.ts

import { writeFileSync } from "node:fs";

import { resetLocalStore, up } from "@poc/fga/local";

import { fgaFile, fgaStore, users } from "./config.ts";

await up();
const link = await resetLocalStore(fgaStore, [users.alice.email]);

writeFileSync(fgaFile, `${JSON.stringify(link, null, 2)}\n`);
console.log(`FGA ${fgaStore}: reset, alice its only Administrator`);
