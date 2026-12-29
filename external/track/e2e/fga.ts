// Sets the suite's FGA store up before `playwright test`, through the
// vendored `@poc/fga` (ADR 0036): starts the local OpenFGA (and Postgres) if
// they aren't running, makes the `track-e2e` store up to date with the
// platform's model, empties it and seeds it, with alice its only
// Administrator and paula a Payroll manager of Acme Construction, as the
// Account App would write her, so she views Entities and so Track (ADR
// 0065), then writes its ids for Playwright's config. Playwright starts its
// web servers before any global setup, and Track needs the store's id when
// it starts. Runs under `tsx`.
//
//   tsx e2e/fga.ts

import { writeFileSync } from "node:fs";

import { recordCoverage, teamCoverage } from "@poc/fga";
import { resetLocalStore, up } from "@poc/fga/local";

import { fgaFile, fgaStore, payrollManagerOf, users } from "./config.ts";

await up();
const link = await resetLocalStore(fgaStore, [users.alice.email]);

// paula's role on Acme, and Entities for her (ADR 0062), and adam's Account
// team, which covers GB and so Acme, with Entities for him, as Entities and
// Account would write them (ADR 0123), written through the local
// OpenFGA's API, which takes no credentials.
const paula = `user:${users.paula.email}`;
const adam = `user:${users.adam.email}`;
const team = "operations_team:01M9E2E000000000000000TM01";
const written = await fetch(`${link.apiUrl}/stores/${link.storeId}/write`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    authorization_model_id: link.modelId,
    writes: {
      tuple_keys: [
        {
          user: paula,
          relation: "payroll_manager",
          object: `account:${payrollManagerOf.id}`,
        },
        { user: paula, relation: "payroll_manager", object: "app:entities" },
        { user: adam, relation: "member", object: team },
        { user: adam, relation: "account_team_member", object: "app:entities" },
        ...teamCoverage(team, "account_team", { country: "GB" }),
        ...recordCoverage(`account:${payrollManagerOf.id}`, payrollManagerOf),
      ],
    },
  }),
});
if (!written.ok) {
  throw new Error(`FGA ${fgaStore}: writing paula's tuples: ${written.status}`);
}

writeFileSync(fgaFile, `${JSON.stringify(link, null, 2)}\n`);
console.log(
  `FGA ${fgaStore}: reset, alice its only Administrator, paula a Payroll manager, adam in an Account team`,
);
