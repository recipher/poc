import type { Insertable } from "kysely";

import { accounts } from "./seeded-accounts.ts";
import type { LegalEntityCopies } from "./types.ts";

/** A seeded Account's id, by its name. */
function accountId(name: string) {
  const account = accounts.find((each) => each.name === name);
  if (!account) throw new Error(`No seeded Account is called ${name}`);
  return account.id;
}

/**
 * Account's hand-kept Copy of the 10 Legal Entities Entities seeds that
 * belong to Accounts, as Entities' Events would leave them, for `seedCopy`
 * to write at `version` 1, so the Legal Entities tab isn't empty locally or
 * on `qa`. Entities' own seed
 * (`external/entities/db/seeded-legal-entities.ts`) holds the same ids and
 * fields, plus its 2 Internal Legal Entities, which Account doesn't keep:
 * change one list, change the other. Neither App imports the other's,
 * and drift is harmless, since an Event at a higher `version` overwrites a
 * Copy.
 *
 * Acme Construction has 3, Harbour Property Group 2, Cobalt Facilities none
 * and every other Account 1. Each is in its Account's Country but Acme's
 * Irish one and Harbour's Portuguese one. Harbour's Brazilian one has no
 * registration number, Granite's and Harbour's Portuguese one share one in
 * two Countries, and Acme's Scottish one is stored as typed, `SC 123456`.
 */
export const legalEntities = [
  {
    id: "01KJNQKN5K5CZ3Z8HHS8STQ9GN",
    accountId: accountId("Acme Construction"),
    legalName: "Acme Construction Ltd",
    country: "GB",
    registrationNumber: "04567812",
  },
  {
    id: "01KJDNKQ5538NDAC7GTNTBF3TS",
    accountId: accountId("Acme Construction"),
    legalName: "Acme Construction (Scotland) Ltd",
    country: "GB",
    registrationNumber: "SC 123456",
  },
  {
    id: "01KJ8S8JD20R3NM8C9GS2AZFK5",
    accountId: accountId("Acme Construction"),
    legalName: "Acme Construction Ireland Ltd",
    country: "IE",
    registrationNumber: "654321",
  },
  {
    id: "01KJK1WYRTYSDK9DYGNKH26GH0",
    accountId: accountId("Brightside Homes"),
    legalName: "Brightside Homes, Inc.",
    country: "US",
    registrationNumber: "84-1234567",
  },
  {
    id: "01KJWTZN4WHJ1FT5QZZJDNVH6B",
    accountId: accountId("Dunmore Estates"),
    legalName: "Dunmore Estates (Pty) Ltd",
    country: "ZA",
    registrationNumber: "2015/123456/07",
  },
  {
    id: "01KJ8CRWFYGFEB5AXEY9XCAXXQ",
    accountId: accountId("Evergreen Maintenance"),
    legalName: "Evergreen Maintenance K.K.",
    country: "JP",
    registrationNumber: "1010001234567",
  },
  {
    id: "01KJZ74HDG3FS1H67W3ZZNPS5T",
    accountId: accountId("Fairway Lettings"),
    legalName: "Fairway Lettings Private Limited",
    country: "IN",
    registrationNumber: "U70100MH2015PTC123456",
  },
  {
    id: "01KJJ2W4J6ZR13VRCP9099CPXD",
    accountId: accountId("Granite & Co"),
    legalName: "Granite & Co Pty Ltd",
    country: "AU",
    registrationNumber: "509123456",
  },
  {
    id: "01KJRQKXA0D619QC71HD0E262Y",
    accountId: accountId("Harbour Property Group"),
    legalName: "Harbour Property Group Ltda.",
    country: "BR",
    registrationNumber: null,
  },
  {
    id: "01KJBT5WD57154QHX5BWPE3TJB",
    accountId: accountId("Harbour Property Group"),
    legalName: "Harbour Property Group Portugal, Lda.",
    country: "PT",
    registrationNumber: "509123456",
  },
] satisfies Omit<Insertable<LegalEntityCopies>, "archived" | "version">[];
