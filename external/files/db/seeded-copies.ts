// What Files' Copies are seeded with, for a local database and the tests:
// the Accounts, Legal Entities, Pay groups, Payroll providers and Operations
// teams the platform seeds, and seven of its Workers. Hand-kept from
// `packages/account/db/seeded-accounts.ts`, `packages/worker/db/seed.ts` and
// `external/entities/db/seeded-*.ts`, which hold the same ids: change one,
// change the other. Files never imports them, and drift is harmless, since
// any Event overwrites a seeded Copy.
import type { Insertable } from "kysely";

import type {
  AccountCopies,
  LegalEntityCopies,
  OperationsTeamCopies,
  PayGroupCopies,
  PayrollProviderCopies,
  WorkerCopies,
} from "./types.ts";

type Seeded<Copy> = Omit<Insertable<Copy>, "archived" | "version">;

/** The id of the one of `records` that `name` names. */
function idOf<Named extends { id: string }>(
  records: readonly Named[],
  key: keyof Named,
  name: string,
): string {
  const found = records.find((record) => record[key] === name);
  if (!found) throw new Error(`Files' seed has no ${name}`);
  return found.id;
}

/** The 8 seeded Accounts, with their Owners and Account members. */
export const seededAccounts = [
  {
    id: "01KH2DJ200SHCYE5YWRWCEN6CD",
    name: "Acme Construction",
    country: "GB",
    ownerEmail: "priyashah@recipher.co.uk",
    memberEmails: ["paulagrant@recipher.co.uk", "wendycole@recipher.co.uk"],
  },
  {
    id: "01KHA4R700G65WGGBC6TEJW7C0",
    name: "Brightside Homes",
    country: "US",
    ownerEmail: "tomhughes@recipher.co.uk",
    memberEmails: [],
  },
  {
    id: "01KHHVYC00NXFW6B26SM9D5VRJ",
    name: "Cobalt Facilities",
    country: "DE",
    ownerEmail: "saranilsson@recipher.co.uk",
    memberEmails: [],
  },
  {
    id: "01KHSK4H004SR7C4EFY1NCMP2G",
    name: "Dunmore Estates",
    country: "ZA",
    ownerEmail: "owenprice@recipher.co.uk",
    memberEmails: [],
  },
  {
    id: "01KJ1AAP00PSEQBBXCNDT44NS0",
    name: "Evergreen Maintenance",
    country: "JP",
    ownerEmail: "meitanaka@recipher.co.uk",
    memberEmails: [],
  },
  {
    id: "01KJ91GV009EH32Y3ZDAE4GTMA",
    name: "Fairway Lettings",
    country: "IN",
    ownerEmail: "ravikumar@recipher.co.uk",
    memberEmails: [],
  },
  {
    id: "01KJGRQ000DBGVB49K713GZJ9S",
    name: "Granite & Co",
    country: "AU",
    ownerEmail: "priyashah@recipher.co.uk",
    memberEmails: [],
  },
  {
    id: "01KJRFX500SHZX7MWT5JRFK92V",
    name: "Harbour Property Group",
    country: "BR",
    ownerEmail: "robertfugui@recipher.co.uk",
    memberEmails: [],
  },
] satisfies Seeded<AccountCopies>[];

/**
 * The 5 seeded Payroll providers: our own two, Internal, and three External,
 * two of them outside the UK. Entities seeds none with members or an
 * Overseas basis: `providersWithBasis` are Files' own.
 */
export const seededPayrollProviders = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP001",
    name: "Recipher Payroll",
    kind: "internal",
    country: "GB",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP002",
    name: "Recipher Payroll NL",
    kind: "internal",
    country: "NL",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP003",
    name: "Northgate Payroll Services",
    kind: "external",
    country: "GB",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP004",
    name: "Liffey Payroll Bureau",
    kind: "external",
    country: "IE",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP005",
    name: "Lohnwerk GmbH",
    kind: "external",
    country: "DE",
  },
] satisfies Seeded<PayrollProviderCopies>[];

/**
 * Those with an Overseas basis in force, so that Files can send to them
 * locally. Recipher Payroll NL has none, so it's the one that's refused.
 */
export const providersWithBasis: readonly string[] = [
  "Liffey Payroll Bureau",
  "Lohnwerk GmbH",
];

/** The 4 seeded Operations teams. Entities seeds none with members. */
export const seededOperationsTeams = [
  { id: "01KJ4M8Z2B3W5Q6R7T8V9TM001", name: "UK Payroll Team" },
  { id: "01KJ4M8Z2B3W5Q6R7T8V9TM002", name: "Scotland Payroll Team" },
  { id: "01KJ4M8Z2B3W5Q6R7T8V9TM003", name: "Netherlands Payroll Team" },
  { id: "01KJ4M8Z2B3W5Q6R7T8V9TM004", name: "Portugal Payroll Team" },
] satisfies Seeded<OperationsTeamCopies>[];

const account = (name: string) => idOf(seededAccounts, "name", name);
const provider = (name: string) => idOf(seededPayrollProviders, "name", name);
const team = (name: string) => idOf(seededOperationsTeams, "name", name);

/**
 * The 12 seeded Legal Entities: 2 Internal, with no Account, then 10 of the
 * Accounts'. Cobalt Facilities has none.
 */
export const seededLegalEntities = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
    legalName: "Recipher Ltd",
    country: "GB",
    accountId: null,
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA2",
    legalName: "Recipher B.V.",
    country: "NL",
    accountId: null,
    payrollProviderId: provider("Recipher Payroll NL"),
    operationsTeamId: team("Netherlands Payroll Team"),
  },
  {
    id: "01KJNQKN5K5CZ3Z8HHS8STQ9GN",
    legalName: "Acme Construction Ltd",
    country: "GB",
    accountId: account("Acme Construction"),
    payrollProviderId: provider("Northgate Payroll Services"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJDNKQ5538NDAC7GTNTBF3TS",
    legalName: "Acme Construction (Scotland) Ltd",
    country: "GB",
    accountId: account("Acme Construction"),
    payrollProviderId: provider("Northgate Payroll Services"),
    operationsTeamId: team("Scotland Payroll Team"),
  },
  {
    id: "01KJ8S8JD20R3NM8C9GS2AZFK5",
    legalName: "Acme Construction Ireland Ltd",
    country: "IE",
    accountId: account("Acme Construction"),
    payrollProviderId: provider("Liffey Payroll Bureau"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJK1WYRTYSDK9DYGNKH26GH0",
    legalName: "Brightside Homes, Inc.",
    country: "US",
    accountId: account("Brightside Homes"),
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJWTZN4WHJ1FT5QZZJDNVH6B",
    legalName: "Dunmore Estates (Pty) Ltd",
    country: "ZA",
    accountId: account("Dunmore Estates"),
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJ8CRWFYGFEB5AXEY9XCAXXQ",
    legalName: "Evergreen Maintenance K.K.",
    country: "JP",
    accountId: account("Evergreen Maintenance"),
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJZ74HDG3FS1H67W3ZZNPS5T",
    legalName: "Fairway Lettings Private Limited",
    country: "IN",
    accountId: account("Fairway Lettings"),
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJJ2W4J6ZR13VRCP9099CPXD",
    legalName: "Granite & Co Pty Ltd",
    country: "AU",
    accountId: account("Granite & Co"),
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("UK Payroll Team"),
  },
  {
    id: "01KJRQKXA0D619QC71HD0E262Y",
    legalName: "Harbour Property Group Ltda.",
    country: "BR",
    accountId: account("Harbour Property Group"),
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("Portugal Payroll Team"),
  },
  {
    id: "01KJBT5WD57154QHX5BWPE3TJB",
    legalName: "Harbour Property Group Portugal, Lda.",
    country: "PT",
    accountId: account("Harbour Property Group"),
    payrollProviderId: provider("Recipher Payroll"),
    operationsTeamId: team("Portugal Payroll Team"),
  },
] satisfies Seeded<LegalEntityCopies>[];

const legalEntity = (name: string) =>
  idOf(seededLegalEntities, "legalName", name);

/**
 * The 15 seeded Pay groups. Two name a Payroll provider of their own; the
 * rest follow their Legal Entity's.
 */
export const seededPayGroups = [
  // Monthly salaried
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG001",
    legalEntityId: legalEntity("Recipher Ltd"),
    payrollProviderId: null,
  },
  // Weekly hourly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG002",
    legalEntityId: legalEntity("Recipher Ltd"),
    payrollProviderId: provider("Northgate Payroll Services"),
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG003",
    legalEntityId: legalEntity("Recipher B.V."),
    payrollProviderId: null,
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG004",
    legalEntityId: legalEntity("Acme Construction Ltd"),
    payrollProviderId: null,
  },
  // Fortnightly site staff
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG005",
    legalEntityId: legalEntity("Acme Construction Ltd"),
    payrollProviderId: provider("Recipher Payroll"),
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG006",
    legalEntityId: legalEntity("Acme Construction (Scotland) Ltd"),
    payrollProviderId: null,
  },
  // Weekly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG007",
    legalEntityId: legalEntity("Acme Construction Ireland Ltd"),
    payrollProviderId: null,
  },
  // Semi-monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG008",
    legalEntityId: legalEntity("Brightside Homes, Inc."),
    payrollProviderId: null,
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG009",
    legalEntityId: legalEntity("Dunmore Estates (Pty) Ltd"),
    payrollProviderId: null,
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG010",
    legalEntityId: legalEntity("Evergreen Maintenance K.K."),
    payrollProviderId: null,
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG011",
    legalEntityId: legalEntity("Fairway Lettings Private Limited"),
    payrollProviderId: null,
  },
  // Fortnightly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG012",
    legalEntityId: legalEntity("Granite & Co Pty Ltd"),
    payrollProviderId: null,
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG013",
    legalEntityId: legalEntity("Harbour Property Group Ltda."),
    payrollProviderId: null,
  },
  // Four-weekly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG014",
    legalEntityId: legalEntity("Harbour Property Group Portugal, Lda."),
    payrollProviderId: null,
  },
  // Monthly
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PG015",
    legalEntityId: legalEntity("Harbour Property Group Portugal, Lda."),
    payrollProviderId: null,
  },
] satisfies Seeded<PayGroupCopies>[];

/**
 * Seven of the seeded Workers: one for each way a Worker, or their Account,
 * is or isn't Connected to a Legal Entity. Their Pay groups are Files' own,
 * as Worker seeds none.
 */
export const seededWorkers = [
  // Employed by their Account's own Legal Entity.
  {
    id: "01KT5CF9004YBANAWJE00T6GBK",
    name: "Oliver Bennett",
    email: "oliverbennett@recipher.co.uk",
    country: "GB",
    accountId: account("Acme Construction"),
    payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG004",
  },
  {
    id: "01KTSZN100ABX9WEK4SJMDDJFA",
    name: "Aoife Byrne",
    email: "aoifebyrne@recipher.co.uk",
    country: "IE",
    accountId: account("Acme Construction"),
    payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG007",
  },
  {
    id: "01KXCCC100M0WHTE0CCCND68MC",
    name: "João Ferreira",
    email: "joaoferreira@recipher.co.uk",
    country: "PT",
    accountId: account("Harbour Property Group"),
    payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG015",
  },
  // EOR workers, in an Internal Legal Entity's Pay group.
  {
    id: "01KE5Q8600QHD3G5NVDNREMKPT",
    name: "Sanne Visser",
    email: "sannevisser@recipher.co.uk",
    country: "NL",
    accountId: account("Acme Construction"),
    payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG003",
  },
  {
    id: "01KW360H0040WBB0H0W32RDJE3",
    name: "Callum Reid",
    email: "callumreid@recipher.co.uk",
    country: "GB",
    accountId: account("Brightside Homes"),
    payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG002",
  },
  // In no Pay group, and of an Account with no Legal Entity.
  {
    id: "01KEN5MG00JT6C9RPDZ898H13J",
    name: "Lotte Peeters",
    email: "lottepeeters@recipher.co.uk",
    country: "BE",
    accountId: account("Cobalt Facilities"),
    payGroupId: null,
  },
  // In no Pay group, and of no Account.
  {
    id: "01KVEJTS00VGMJK1D4MQF9ZJJ2",
    name: "Hannah Price",
    email: "hannahprice@recipher.co.uk",
    country: "GB",
    accountId: null,
    payGroupId: null,
  },
] satisfies Seeded<WorkerCopies>[];
