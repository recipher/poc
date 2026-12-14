import type { Insertable } from "kysely";

import { seededAccount as accountId } from "./seeded-accounts.ts";
import type { LegalEntityCopies, PayGroupCopies } from "./types.ts";

type Seeded<T> = Omit<Insertable<T>, "archived" | "version">;

/**
 * Time's hand-kept Copy of Worker's 12 seeded Legal Entities, Internal ones
 * included (with no Account), as Entities' Events would leave them, for
 * `localSeed` to write at `version` 1, so a Worker's page can name their Pay
 * group in Isolation, tests and e2e. Worker's own seed
 * (`packages/worker/db/seeded-entities.ts`, `legalEntities`), itself a
 * copy of Entities' (`external/entities/db/seeded-legal-entities.ts`),
 * holds the same ids, legal names, Countries and Accounts: change one list,
 * change the others. Entities seeds no Closures or Worked Holidays, so
 * neither does this: the Copy's columns default to none. Time never
 * imports them, and drift is harmless, since an Event at a higher
 * `version`, or Entities' announce, overwrites a Copy.
 */
export const seededLegalEntities: Seeded<LegalEntityCopies>[] = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
    legalName: "Recipher Ltd",
    country: "GB",
    accountId: null,
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA2",
    legalName: "Recipher B.V.",
    country: "NL",
    accountId: null,
  },
  {
    id: "01KJNQKN5K5CZ3Z8HHS8STQ9GN",
    legalName: "Acme Construction Ltd",
    country: "GB",
    accountId: accountId("Acme Construction"),
  },
  {
    id: "01KJDNKQ5538NDAC7GTNTBF3TS",
    legalName: "Acme Construction (Scotland) Ltd",
    country: "GB",
    accountId: accountId("Acme Construction"),
  },
  {
    id: "01KJ8S8JD20R3NM8C9GS2AZFK5",
    legalName: "Acme Construction Ireland Ltd",
    country: "IE",
    accountId: accountId("Acme Construction"),
  },
  {
    id: "01KJK1WYRTYSDK9DYGNKH26GH0",
    legalName: "Brightside Homes, Inc.",
    country: "US",
    accountId: accountId("Brightside Homes"),
  },
  {
    id: "01KJWTZN4WHJ1FT5QZZJDNVH6B",
    legalName: "Dunmore Estates (Pty) Ltd",
    country: "ZA",
    accountId: accountId("Dunmore Estates"),
  },
  {
    id: "01KJ8CRWFYGFEB5AXEY9XCAXXQ",
    legalName: "Evergreen Maintenance K.K.",
    country: "JP",
    accountId: accountId("Evergreen Maintenance"),
  },
  {
    id: "01KJZ74HDG3FS1H67W3ZZNPS5T",
    legalName: "Fairway Lettings Private Limited",
    country: "IN",
    accountId: accountId("Fairway Lettings"),
  },
  {
    id: "01KJJ2W4J6ZR13VRCP9099CPXD",
    legalName: "Granite & Co Pty Ltd",
    country: "AU",
    accountId: accountId("Granite & Co"),
  },
  {
    id: "01KJRQKXA0D619QC71HD0E262Y",
    legalName: "Harbour Property Group Ltda.",
    country: "BR",
    accountId: accountId("Harbour Property Group"),
  },
  {
    id: "01KJBT5WD57154QHX5BWPE3TJB",
    legalName: "Harbour Property Group Portugal, Lda.",
    country: "PT",
    accountId: accountId("Harbour Property Group"),
  },
];

/** A seeded Legal Entity's id, by its legal name. */
function legalEntityId(legalName: string) {
  const legalEntity = seededLegalEntities.find(
    (each) => each.legalName === legalName,
  );
  if (!legalEntity) throw new Error(`No seeded Legal Entity is ${legalName}`);
  return legalEntity.id;
}

/**
 * Time's hand-kept Copy of Worker's 15 seeded Pay groups, as Entities'
 * Events would leave them, for `seedCopy` to write at `version` 1. Worker's
 * own seed (`packages/worker/db/seeded-entities.ts`, `payGroups`), and
 * Entities' (`external/entities/db/seeded-pay-groups.ts`), hold the same
 * ids, names and Legal Entities: change one list, change the others, as
 * for `seededLegalEntities`.
 */
export const seededPayGroups: Seeded<PayGroupCopies>[] = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG001",
    name: "Monthly salaried",
    legalEntityId: legalEntityId("Recipher Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG002",
    name: "Weekly hourly",
    legalEntityId: legalEntityId("Recipher Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG003",
    name: "Monthly",
    legalEntityId: legalEntityId("Recipher B.V."),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG004",
    name: "Monthly",
    legalEntityId: legalEntityId("Acme Construction Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG005",
    name: "Fortnightly site staff",
    legalEntityId: legalEntityId("Acme Construction Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG006",
    name: "Monthly",
    legalEntityId: legalEntityId("Acme Construction (Scotland) Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG007",
    name: "Weekly",
    legalEntityId: legalEntityId("Acme Construction Ireland Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG008",
    name: "Semi-monthly",
    legalEntityId: legalEntityId("Brightside Homes, Inc."),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG009",
    name: "Monthly",
    legalEntityId: legalEntityId("Dunmore Estates (Pty) Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG010",
    name: "Monthly",
    legalEntityId: legalEntityId("Evergreen Maintenance K.K."),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG011",
    name: "Monthly",
    legalEntityId: legalEntityId("Fairway Lettings Private Limited"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG012",
    name: "Fortnightly",
    legalEntityId: legalEntityId("Granite & Co Pty Ltd"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG013",
    name: "Monthly",
    legalEntityId: legalEntityId("Harbour Property Group Ltda."),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG014",
    name: "Four-weekly",
    legalEntityId: legalEntityId("Harbour Property Group Portugal, Lda."),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG015",
    name: "Monthly",
    legalEntityId: legalEntityId("Harbour Property Group Portugal, Lda."),
  },
];
