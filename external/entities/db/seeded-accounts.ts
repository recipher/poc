import type { Insertable } from "kysely";

import type { AccountCopies } from "./types.ts";

/**
 * Entities' hand-kept Copy of the platform's 8 seeded Accounts, as
 * Account's Events would leave them, for `seedCopy` to write at `version`
 * 1, so Belongs to and the list's filter work in Isolation, tests and e2e.
 * Account's own seed (`packages/account/db/seeded-accounts.ts`) holds the
 * same ids, names and Countries: change one list, change the other. Entities
 * never imports it, and drift is harmless, since an Event at a higher
 * `version` overwrites a Copy.
 */
export const seededAccounts = [
  {
    id: "01KH2DJ200SHCYE5YWRWCEN6CD",
    name: "Acme Construction",
    country: "GB",
  },
  { id: "01KHA4R700G65WGGBC6TEJW7C0", name: "Brightside Homes", country: "US" },
  {
    id: "01KHHVYC00NXFW6B26SM9D5VRJ",
    name: "Cobalt Facilities",
    country: "DE",
  },
  { id: "01KHSK4H004SR7C4EFY1NCMP2G", name: "Dunmore Estates", country: "ZA" },
  {
    id: "01KJ1AAP00PSEQBBXCNDT44NS0",
    name: "Evergreen Maintenance",
    country: "JP",
  },
  { id: "01KJ91GV009EH32Y3ZDAE4GTMA", name: "Fairway Lettings", country: "IN" },
  { id: "01KJGRQ000DBGVB49K713GZJ9S", name: "Granite & Co", country: "AU" },
  {
    id: "01KJRFX500SHZX7MWT5JRFK92V",
    name: "Harbour Property Group",
    country: "BR",
  },
] satisfies Omit<Insertable<AccountCopies>, "archived" | "version">[];
