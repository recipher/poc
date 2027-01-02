// Sets the suite's FGA store up before `playwright test`, through the
// vendored `@poc/fga` (ADR 0036): starts the local OpenFGA (and Postgres) if
// they aren't running, makes the `files-e2e` store up to date with the
// platform's model, empties it and seeds it, with alice its only
// Administrator, olivia a member of two Operations teams and pat of a Payroll
// provider, as Entities would write them (ADRs 0109 and 0110), the Worker she sends to the owner of his own
// record, as Worker would, and paula a Payroll manager, as Account would
// (ADR 0111), then writes its ids for Playwright's config.
// Playwright starts its web servers before any global setup, and Files needs
// the store's id when it starts. Runs under `tsx`.
//
//   tsx e2e/fga.ts

import { writeFileSync } from "node:fs";

import { resetLocalStore, up } from "@poc/fga/local";

import {
  fgaFile,
  fgaStore,
  operationsTeam,
  otherRecipient,
  otherTeam,
  overseasProvider,
  recipient,
  users,
} from "./config.ts";

await up();
const link = await resetLocalStore(fgaStore, [users.alice.email]);

// Who is on each side, and the memberships of Apps their records give them,
// as the App that keeps each would write them, through the local OpenFGA's
// API, which takes no credentials. No tuple shows Files to the Worker: one of
// the platform's fixed tuples does, which `resetLocalStore` writes.
const olivia = `user:${users.olivia.email}`;
const paula = `user:${users.paula.email}`;
const pat = `user:${users.pat.email}`;
const team = `operations_team:${operationsTeam.id}`;
const team2 = `operations_team:${otherTeam.id}`;
const written = await fetch(`${link.apiUrl}/stores/${link.storeId}/write`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    authorization_model_id: link.modelId,
    writes: {
      tuple_keys: [
        { user: "platform:poc", relation: "platform", object: team },
        { user: olivia, relation: "member", object: team },
        { user: "platform:poc", relation: "platform", object: team2 },
        { user: olivia, relation: "member", object: team2 },
        { user: olivia, relation: "operations_member", object: "app:files" },
        {
          user: `user:${recipient.email}`,
          relation: "owner",
          object: `worker:${recipient.id}`,
        },
        {
          user: `user:${recipient.email}`,
          relation: "member",
          object: "app:worker",
        },
        {
          user: paula,
          relation: "payroll_manager",
          object: `account:${otherRecipient.id}`,
        },
        { user: paula, relation: "payroll_manager", object: "app:files" },
        {
          user: pat,
          relation: "member",
          object: `payroll_provider:${overseasProvider.id}`,
        },
        {
          user: pat,
          relation: "payroll_provider_member",
          object: "app:files",
        },
      ],
    },
  }),
});
if (!written.ok) {
  throw new Error(`FGA ${fgaStore}: writing its tuples: ${written.status}`);
}

writeFileSync(fgaFile, `${JSON.stringify(link, null, 2)}\n`);
console.log(
  `FGA ${fgaStore}: reset, alice its only Administrator, olivia in ${operationsTeam.name}`,
);
