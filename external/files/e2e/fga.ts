// Sets the suite's FGA store up before `playwright test`, through the
// vendored `@poc/fga` (ADR 0036): starts the local OpenFGA (and Postgres) if
// they aren't running, makes the `files-e2e` store up to date with the
// platform's model, empties it and seeds it, with alice its only
// Administrator and olivia a member of an Operations team, as Entities would
// write her (ADR 0109), the Worker she sends to the owner of his own
// record, as Worker would, and paula a Payroll manager, as Account would, with
// Files shown to both (ADR 0111), then writes its ids for Playwright's config. Playwright
// starts its web servers before any global setup, and Files needs the
// store's id when it starts. Runs under `tsx`.
//
//   tsx e2e/fga.ts

import { writeFileSync } from "node:fs";

import { resetLocalStore, up } from "@poc/fga/local";

import {
  fgaFile,
  fgaStore,
  operationsTeam,
  otherRecipient,
  recipient,
  users,
} from "./config.ts";

await up();
const link = await resetLocalStore(fgaStore, [users.alice.email]);

// Who is on each side, and Files for them, written through the local
// OpenFGA's API, which takes no credentials.
const olivia = `user:${users.olivia.email}`;
const paula = `user:${users.paula.email}`;
const team = `operations_team:${operationsTeam.id}`;
const written = await fetch(`${link.apiUrl}/stores/${link.storeId}/write`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    authorization_model_id: link.modelId,
    writes: {
      tuple_keys: [
        { user: "platform:poc", relation: "platform", object: team },
        { user: olivia, relation: "member", object: team },
        { user: olivia, relation: "operations_member", object: "app:files" },
        {
          user: `user:${recipient.email}`,
          relation: "owner",
          object: `worker:${recipient.id}`,
        },
        // Files for every Worker and Account Owner, as one tuple.
        {
          user: `user:${recipient.email}`,
          relation: "member",
          object: "app:worker",
        },
        { user: "app:worker", relation: "viewer_app", object: "app:files" },
        {
          user: paula,
          relation: "payroll_manager",
          object: `account:${otherRecipient.id}`,
        },
        { user: paula, relation: "payroll_manager", object: "app:files" },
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
