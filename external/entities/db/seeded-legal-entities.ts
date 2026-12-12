import { seededAccounts } from "./seeded-accounts.ts";
import { seededOperationsTeams } from "./seeded-operations-teams.ts";
import { seededPayrollProviders } from "./seeded-payroll-providers.ts";

/** A seeded Account's id, by its name. */
function accountId(name: string) {
  const account = seededAccounts.find((each) => each.name === name);
  if (!account) throw new Error(`No seeded Account is called ${name}`);
  return account.id;
}

/** A seeded Payroll provider's id, by its name. */
function payrollProviderId(name: string) {
  const payrollProvider = seededPayrollProviders.find(
    (each) => each.name === name,
  );
  if (!payrollProvider)
    throw new Error(`No seeded Payroll provider is called ${name}`);
  return payrollProvider.id;
}

/** A seeded Operations team's id, by its name. */
function operationsTeamId(name: string) {
  const operationsTeam = seededOperationsTeams.find(
    (each) => each.name === name,
  );
  if (!operationsTeam)
    throw new Error(`No seeded Operations team is called ${name}`);
  return operationsTeam.id;
}

/**
 * A seeded Legal Entity: its seeded fields, `id` included, and nothing else.
 * Its Payroll provider and Operations team are seeded ones, part of its
 * row, so a reseed puts them back too.
 */
export interface SeededLegalEntity {
  id: string;
  legalName: string;
  country: string;
  /** Its Region within its Country, by its ISO 3166-2 code, if any. */
  region: string | null;
  registrationNumber: string | null;
  accountId: string | null;
  payrollProviderId: string;
  operationsTeamId: string;
}

/**
 * Entities' 12 seeded Legal Entities, with fixed ULIDs, none Archived,
 * because a reseed would un-Archive one: 2 Internal, then 10 belonging to
 * the platform's seeded Accounts.
 *
 * The 10 match Account's hand-kept Copy of them exactly, in
 * `packages/account/db/seeded-legal-entities.ts`: same ids, legal names,
 * Countries, registration numbers and Accounts. All 12 match Worker's, in
 * `packages/worker/db/seeded-entities.ts`: same ids, legal names, Countries
 * and Accounts. Change one list, change the others. Neither App imports the other's, and drift is harmless, since an
 * Event at a higher `version` overwrites a Copy.
 *
 * Acme Construction has 3, Harbour Property Group 2, Cobalt Facilities none
 * and every other Account 1. Each is in its Account's Country but Acme's
 * Irish one and Harbour's Portuguese one. Harbour's Brazilian one has no
 * registration number, Granite's and Harbour's Portuguese one share one in
 * two Countries, and Acme's Scottish one is stored as typed, `SC 123456`,
 * and is the one in a Region, `GB-SCT`, so Schedules show Region Holidays.
 *
 * Recipher's own Payroll providers run the Internal ones, Northgate the
 * British ones of Acme's and Liffey the Irish one, and Recipher Payroll, in
 * GB, every other, each in another Country from its own. None uses
 * Lohnwerk.
 *
 * The Netherlands Payroll Team operates Recipher B.V., the Scotland Payroll
 * Team Acme's Scottish one, and the Portugal Payroll Team both of
 * Harbour's; the UK Payroll Team operates every other.
 */
export const seededLegalEntities: SeededLegalEntity[] = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
    accountId: null,
    legalName: "Recipher Ltd",
    country: "GB",
    region: null,
    registrationNumber: "09876543",
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA2",
    accountId: null,
    legalName: "Recipher B.V.",
    country: "NL",
    region: null,
    registrationNumber: "81234567",
    payrollProviderId: payrollProviderId("Recipher Payroll NL"),
    operationsTeamId: operationsTeamId("Netherlands Payroll Team"),
  },
  {
    id: "01KJNQKN5K5CZ3Z8HHS8STQ9GN",
    accountId: accountId("Acme Construction"),
    legalName: "Acme Construction Ltd",
    country: "GB",
    region: null,
    registrationNumber: "04567812",
    payrollProviderId: payrollProviderId("Northgate Payroll Services"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJDNKQ5538NDAC7GTNTBF3TS",
    accountId: accountId("Acme Construction"),
    legalName: "Acme Construction (Scotland) Ltd",
    country: "GB",
    region: "GB-SCT",
    registrationNumber: "SC 123456",
    payrollProviderId: payrollProviderId("Northgate Payroll Services"),
    operationsTeamId: operationsTeamId("Scotland Payroll Team"),
  },
  {
    id: "01KJ8S8JD20R3NM8C9GS2AZFK5",
    accountId: accountId("Acme Construction"),
    legalName: "Acme Construction Ireland Ltd",
    country: "IE",
    region: null,
    registrationNumber: "654321",
    payrollProviderId: payrollProviderId("Liffey Payroll Bureau"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJK1WYRTYSDK9DYGNKH26GH0",
    accountId: accountId("Brightside Homes"),
    legalName: "Brightside Homes, Inc.",
    country: "US",
    region: null,
    registrationNumber: "84-1234567",
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJWTZN4WHJ1FT5QZZJDNVH6B",
    accountId: accountId("Dunmore Estates"),
    legalName: "Dunmore Estates (Pty) Ltd",
    country: "ZA",
    region: null,
    registrationNumber: "2015/123456/07",
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJ8CRWFYGFEB5AXEY9XCAXXQ",
    accountId: accountId("Evergreen Maintenance"),
    legalName: "Evergreen Maintenance K.K.",
    country: "JP",
    region: null,
    registrationNumber: "1010001234567",
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJZ74HDG3FS1H67W3ZZNPS5T",
    accountId: accountId("Fairway Lettings"),
    legalName: "Fairway Lettings Private Limited",
    country: "IN",
    region: null,
    registrationNumber: "U70100MH2015PTC123456",
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJJ2W4J6ZR13VRCP9099CPXD",
    accountId: accountId("Granite & Co"),
    legalName: "Granite & Co Pty Ltd",
    country: "AU",
    region: null,
    registrationNumber: "509123456",
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("UK Payroll Team"),
  },
  {
    id: "01KJRQKXA0D619QC71HD0E262Y",
    accountId: accountId("Harbour Property Group"),
    legalName: "Harbour Property Group Ltda.",
    country: "BR",
    region: null,
    registrationNumber: null,
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("Portugal Payroll Team"),
  },
  {
    id: "01KJBT5WD57154QHX5BWPE3TJB",
    accountId: accountId("Harbour Property Group"),
    legalName: "Harbour Property Group Portugal, Lda.",
    country: "PT",
    region: null,
    registrationNumber: "509123456",
    payrollProviderId: payrollProviderId("Recipher Payroll"),
    operationsTeamId: operationsTeamId("Portugal Payroll Team"),
  },
];
