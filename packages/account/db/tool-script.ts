// `npm run tool`: runs one of Account's Tools as a given User, without the
// Shell (`@poc/tools`' README, "Running a Tool by hand"):
//
//   npm run tool -w @poc/account -- find_accounts '{"query":"brightside"}' --as alice@example.com
//
// It reads the local `account` database as `account_app` and asks the local
// OpenFGA's `dev` store, so it needs `npm run db:dev` and `npm run fga:dev`
// to have run. It writes no Events and no tuples.
import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { memoryPublisher } from "@poc/events/server";
import { fgaAsker, fgaReader } from "@poc/fga";
import { localLinks } from "@poc/fga/local";
import { toolScript } from "@poc/tools/script";

import { createAccountData } from "../app/data/accounts.server.ts";
import { accountTools } from "../app/tools/index.ts";
import type { DB } from "./types.ts";

const db = createDb<DB>(appConnection("account"), { max: 1 });

await toolScript({
  slug: "account",
  tools: accountTools,
  // Read once a Tool is run, so the usage needs no keys file.
  asker: (email) =>
    fgaAsker({ client: fgaReader(localLinks("dev").reader), email }),
  context: (user, asker) => ({
    // Tools only read: nothing is published, and no tuple written.
    accounts: createAccountData(db, user, memoryPublisher(), {
      write: async () => {},
    }),
    asker,
  }),
  close: () => db.destroy(),
});
