import type { Insertable } from "kysely";

import type { AccountCopies } from "./types.ts";

/**
 * Time's hand-kept Copy of the platform's 8 seeded Accounts, with their
 * Owners and Account members by email, as Account's Events would leave
 * them, for `seedCopy` to write at `version` 1, so the list and its cache
 * clearing work in Isolation, tests and e2e. Account's own seed
 * (`packages/account/db/seeded-accounts.ts`, `accounts` and `members`)
 * holds the same ids, names, Countries, Regions, Owners and members: change
 * one list, change the other. It seeds no Closures or Worked Holidays, so
 * neither does this. Time never imports it, and drift is harmless, since an
 * Event at a higher `version`, or Account's announce, overwrites a Copy.
 */
export const seededAccounts = [
  {
    id: "01KH2DJ200SHCYE5YWRWCEN6CD",
    name: "Acme Construction",
    country: "GB",
    region: "GB-ENG",
    ownerEmail: "priyashah@recipher.co.uk",
    // Its Payroll manager and Workforce manager.
    memberEmails: ["paulagrant@recipher.co.uk", "wendycole@recipher.co.uk"],
  },
  {
    id: "01KHA4R700G65WGGBC6TEJW7C0",
    name: "Brightside Homes",
    country: "US",
    region: "US-TX",
    ownerEmail: "tomhughes@recipher.co.uk",
  },
  {
    id: "01KHHVYC00NXFW6B26SM9D5VRJ",
    name: "Cobalt Facilities",
    country: "DE",
    region: "DE-BY",
    ownerEmail: "saranilsson@recipher.co.uk",
  },
  {
    id: "01KHSK4H004SR7C4EFY1NCMP2G",
    name: "Dunmore Estates",
    country: "ZA",
    region: "ZA-WC",
    ownerEmail: "owenprice@recipher.co.uk",
  },
  {
    id: "01KJ1AAP00PSEQBBXCNDT44NS0",
    name: "Evergreen Maintenance",
    country: "JP",
    region: "JP-13",
    ownerEmail: "meitanaka@recipher.co.uk",
  },
  {
    id: "01KJ91GV009EH32Y3ZDAE4GTMA",
    name: "Fairway Lettings",
    country: "IN",
    region: "IN-MH",
    ownerEmail: "ravikumar@recipher.co.uk",
  },
  {
    id: "01KJGRQ000DBGVB49K713GZJ9S",
    name: "Granite & Co",
    country: "AU",
    region: null,
    // Acme's Owner's second Account.
    ownerEmail: "priyashah@recipher.co.uk",
  },
  {
    id: "01KJRFX500SHZX7MWT5JRFK92V",
    name: "Harbour Property Group",
    country: "BR",
    region: "BR-SP",
    ownerEmail: "robertfugui@recipher.co.uk",
  },
] satisfies Omit<Insertable<AccountCopies>, "archived" | "version">[];

/** The id of the Account Time's Copy seeds as `name`. */
export function seededAccount(name: string) {
  const account = seededAccounts.find((account) => account.name === name);
  if (!account) throw new Error(`Time's seed has no Account ${name}`);
  return account.id;
}
