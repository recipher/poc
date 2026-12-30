// What Time's e2e server and its stub agree on: ports, URLs, Time's client
// at the stub and the stub's Users. Imports no vendored `@poc/*`:
// Playwright's config reads it, and neither Node nor Playwright strips types
// under `node_modules`, where they are. The scripts that do import them run
// under `tsx`.

import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Time's port for the suite, and the stub's: their own, 201 above Time's
 * `sst dev` port, past the platform's e2e (5273 to 5284), Holidays' (5380
 * and 5381) and Entities' (5382 and 5383), so the suite runs alongside
 * `npm run dev`, `npm run dev:isolated` and every other e2e.
 */
export const timePort = 5384;
export const stubPort = 5385;

/**
 * Time in Isolation, at its own hostname, as `dev:isolated` runs it.
 * Browsers resolve `*.localhost` themselves; Node can't, so the suite waits
 * on the server at plain `localhost`, at a static asset, since Isolation
 * redirects its pages to its own hostname.
 */
export const timeUrl = `http://time.poc.localhost:${timePort}`;
export const timeReadyUrl = `http://localhost:${timePort}/favicon.ico`;

/**
 * The suite's today, which Time's server reads from `TIME_TODAY`, so what
 * the pages show doesn't move with the clock: a Monday in 2026 after the
 * seed's Start date in this Leave year (13 April) and its past Leaving date
 * (31 March), before its Leaving date to come (31 March 2027).
 */
export const today = "2026-06-15";

export const stubHost = `localhost:${stubPort}`;
export const stubUrl = `https://${stubHost}`;

export const timeClient = {
  clientId: "poc-e2e-time",
  clientSecret: "poc-e2e-time-secret",
  cookieSecret: "poc-e2e-time-cookie-secret-long-enough-to-encrypt-it",
};

export const shellClientId = "poc-e2e-shell";

/**
 * The stub's Users, who sign in without a password. Keyed by id, their ID
 * tokens' `sub`. FGA alone decides who may use Time, whom its list shows,
 * and the Isolated navigation, from the tuples `e2e/fga.ts` writes as
 * Worker's and Account's drains would:
 *
 * - alice, an Administrator, the suite's only one, sees every Worker, and
 *   is a Worker too (`administratorsWorker`), so has My time off, Team,
 *   Approvals, Policies and Entitlements.
 * - bob has no tuples.
 * - paula is a Payroll manager of Acme Construction (`payrollManagerOf`),
 *   who may use Entities but not Worker, so not Time.
 * - tom is the Owner of Brightside Homes (`accountOwnerOf`), so sees its
 *   Workers alone in Team.
 * - sanne is a seeded Worker (`ownWorker`), the Owner of her own Worker
 *   alone, so has only My time off and, as the seed makes her Timesheet
 *   Required, My timesheet.
 * - wendy is a Workforce manager of Acme Construction, managing only a
 *   Worker Time's Copy doesn't hold (`unheldWorker`), so sees an empty
 *   list in Team.
 * - kenji is a seeded Worker on tom's Account (`askingWorker`), the Owner
 *   of his own Worker alone, so has only My time off: he asks while tom
 *   listens for Nudges.
 * - lucia and diego are Workers in Spain the suite's database setup adds
 *   (`recordingWorker`, `correctingWorker`), each the Owner of their own
 *   alone, so has My time off and, Spain's Timesheet being Required, My
 *   timesheet: `my-timesheet.spec.ts` records a week as lucia and makes a
 *   Correction as diego.
 * - sara is the Owner of Cobalt Facilities (`parentalLeaveAccount`), so
 *   sees its Workers alone in Team, and decides their parental leave.
 * - rhys is a Worker on Cobalt Facilities in the United Kingdom the
 *   suite's database setup adds (`expectingWorker`), the Owner of his own
 *   alone, so has only My time off: he asks for Paternity leave for a new
 *   Arrival in `parental-leave.spec.ts`.
 * - lea is a Worker on Cobalt Facilities in France the suite's database
 *   setup adds (`bereavedWorker`), the Owner of her own alone, so has only
 *   My time off: she asks for leave after a death in
 *   `occasion-leave.spec.ts`.
 * - aino is a Worker Unallocated in Finland the suite's database setup
 *   adds (`rollingWorker`), the Owner of her own alone, so has only My time
 *   off: she asks for leave in a Rolling period in `rolling-leave.spec.ts`.
 * - nora is a Worker Unallocated in Norway the suite's database setup adds
 *   (`steppedWorker`), with a Service date, the Owner of her own alone, so
 *   has only My time off: she reads her next Step in `steps.spec.ts`.
 * - giulia is a Worker Unallocated in Italy the suite's database setup adds
 *   (`ownLeaveYearWorker`), the Owner of her own alone, so has only My time
 *   off: she sees her own Leave year in `leave-years.spec.ts`.
 * - kadri is a Worker Unallocated in Estonia the suite's database setup
 *   adds (`templateWorker`), the Owner of her own alone, so has only My
 *   time off: she sees what Estonia's Country template gives her in
 *   `country-templates.spec.ts`.
 * - elena and tyler are seeded Workers in California (`regionWorker`,
 *   `hiddenRegionWorker`), each the Owner of their own alone, so have only
 *   My time off: each sees whether California's Region Policy reaches them in
 *   `region-policies.spec.ts`.
 * - bruna is a Worker Unallocated in Brazil the suite's database setup adds
 *   (`calendarDaysWorker`), the Owner of her own alone, so has only My time
 *   off: she asks for leave across a Holiday in `calendar-days.spec.ts`.
 * - helen is in an HR team that covers the Netherlands (ADR 0123), so sees
 *   sanne, femke and herself in Team. She's a Worker Unallocated there too,
 *   whom the suite's database setup adds (`coveringWorker`).
 * - femke is a Worker Unallocated in the Netherlands the suite's database
 *   setup adds (`coveredWorker`), the Owner of her own alone: she asks helen
 *   for leave in `hr-team-member.spec.ts`.
 * - hana is an HR manager of Brightside Homes, tom's Account, so sees its
 *   Workers alone in Team, as he does.
 * - mei is the Owner of Evergreen Maintenance (`ownStepsAccount`), naoko an
 *   HR manager of it, and grace a seeded Worker on it (`steppingWorker`), the
 *   Owner of her own alone: mei gives it Approval steps of its own, and she
 *   and naoko pass one each of grace's request, in `approvals.spec.ts`.
 *
 * tom's, sanne's, wendy's, kenji's, sara's, elena's, tyler's, mei's and
 * grace's emails are
 * those Account's and Worker's seeds give them.
 */
export const users = {
  alice: { name: "Alice Martin", email: "alice@example.com" },
  bob: { name: "Bob Okafor", email: "bob@example.com" },
  paula: { name: "Paula Grant", email: "paula@example.com" },
  tom: { name: "Tom Hughes", email: "tomhughes@recipher.co.uk" },
  sanne: { name: "Sanne Visser", email: "sannevisser@recipher.co.uk" },
  wendy: { name: "Wendy Cole", email: "wendycole@recipher.co.uk" },
  kenji: { name: "Kenji Watanabe", email: "kenjiwatanabe@recipher.co.uk" },
  lucia: { name: "Lucía Romero", email: "luciaromero@example.com" },
  diego: { name: "Diego Navarro", email: "diegonavarro@example.com" },
  elena: { name: "Elena Vargas", email: "elenavargas@recipher.co.uk" },
  tyler: { name: "Tyler Brooks", email: "tylerbrooks@recipher.co.uk" },
  sara: { name: "Sara Nilsson", email: "saranilsson@recipher.co.uk" },
  rhys: { name: "Rhys Morgan", email: "rhysmorgan@example.com" },
  freja: { name: "Freja Hansen", email: "frejahansen@example.com" },
  lea: { name: "Léa Moreau", email: "leamoreau@example.com" },
  aino: { name: "Aino Virtanen", email: "ainovirtanen@example.com" },
  nora: { name: "Nora Berg", email: "noraberg@example.com" },
  giulia: { name: "Giulia Conti", email: "giuliaconti@example.com" },
  kadri: { name: "Kadri Tamm", email: "kadritamm@example.com" },
  bruna: { name: "Bruna Alves", email: "brunaalves@example.com" },
  helen: { name: "Helen Ward", email: "helenward@recipher.co.uk" },
  femke: { name: "Femke Bakker", email: "femkebakker@example.com" },
  hana: { name: "Hana Sato", email: "hanasato@example.com" },
  mei: { name: "Mei Tanaka", email: "meitanaka@recipher.co.uk" },
  naoko: { name: "Naoko Abe", email: "naokoabe@example.com" },
  grace: { name: "Grace Nakato", email: "gracenakato@recipher.co.uk" },
} as const;

export type UserName = keyof typeof users;

/**
 * The seeded Account whose Payroll manager paula is, in the suite's FGA
 * store as the Account App would write it (ADR 0062).
 */
export const payrollManagerOf = {
  id: "01KH2DJ200SHCYE5YWRWCEN6CD",
  name: "Acme Construction",
};

/**
 * The seeded Account tom owns, with its six seeded Workers, each of whom
 * the suite's FGA store puts on it as Worker's drain would.
 */
export const accountOwnerOf = {
  id: "01KHA4R700G65WGGBC6TEJW7C0",
  name: "Brightside Homes",
  workers: 6,
};

/**
 * The seeded Account mei owns, whose Approval workflow `approvals.spec.ts`
 * changes. No other spec touches it or its Workers.
 */
export const ownStepsAccount = {
  id: "01KJ1AAP00PSEQBBXCNDT44NS0",
  name: "Evergreen Maintenance",
};

/** The seeded Worker grace is, and owns, in Uganda on mei's Account. */
export const steppingWorker = {
  id: "01KHSK4H00EXBPT3C5M8ZTG74Z",
  name: "Grace Nakato",
};

/**
 * The seeded Worker elena is, and owns, in California on Dunmore Estates,
 * which has no Policy in the United States, so whatever California's says
 * reaches her. California has no Policy until `region-policies.spec.ts` adds
 * it. No other spec touches her or it.
 */
export const regionWorker = {
  id: "01M96WSP00JPRAACHBV7K8RZ64",
  name: "Elena Vargas",
};

/**
 * The seeded Worker tyler is, and owns, in California on Fairway Lettings,
 * whose Policy for the whole of the United States the suite's database setup
 * adds (`database.ts`): 3 days' Sickness, which hides California's. No other
 * spec touches him or that Policy.
 */
export const hiddenRegionWorker = {
  id: "01MA0MRW00CMK5PKX18KH0Q4MG",
  name: "Tyler Brooks",
};

/** The seeded Worker sanne is, and owns, on Acme Construction. */
export const ownWorker = {
  id: "01KE5Q8600QHD3G5NVDNREMKPT",
  name: "Sanne Visser",
};

/**
 * The seeded Worker on Brightside Homes kenji is, and owns, in Japan: he
 * asks for Leave in the Nudge test, while tom's Team listens, and tom
 * corrects his Timesheet (`kenjisRecordedDay`).
 */
export const askingWorker = {
  id: "01KH2DJ200ANPDR339BN0RCDS5",
  name: "Kenji Watanabe",
};

/**
 * The day Kenji recorded, as the global setup writes it, with Brightside
 * Homes' Policy in Japan making his Timesheet Required from 1 June: tom
 * corrects it from Team's Timesheet tab.
 */
export const kenjisRecordedDay = {
  date: "2026-06-02",
  label: "Tue 2 Jun",
  stretch: { start: "09:00", end: "17:00" },
};

/**
 * The seeded Account sara owns, whose nine seeded Workers in the United
 * Kingdom, Germany, Sweden and the United States the seed gives parental
 * leave, each of whom the suite's FGA store puts on it as Worker's drain
 * would, with rhys's and lea's own (`expectingWorker`, `bereavedWorker`).
 */
export const parentalLeaveAccount = {
  id: "01KHHVYC00NXFW6B26SM9D5VRJ",
  name: "Cobalt Facilities",
};

/**
 * rhys's own Worker, on Cobalt Facilities in the United Kingdom, which no
 * seed holds: the suite's database setup adds its Copy by a hand-made
 * `Worker added` through `receive` (`database.ts`), and `fga.ts` makes rhys
 * its Owner and puts it on sara's Account. Cobalt's Policy there offers
 * Paternity leave, 2 weeks for each Arrival, from the day itself to 52
 * weeks after, in one Block: `parental-leave.spec.ts` asks for it. No other
 * spec touches him.
 */
export const expectingWorker = {
  id: "01KH00000000000000000828R1",
  name: users.rhys.name,
};

/**
 * lea's own Worker, on Cobalt Facilities in France, which no seed holds:
 * the suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), and `fga.ts` makes lea its Owner and
 * puts it on sara's Account. France's seeded Policy, which Cobalt has none
 * over, offers Family-event leave by Case: `occasion-leave.spec.ts` asks
 * for it. No other spec touches her.
 */
export const bereavedWorker = {
  id: "01KH00000000000000001187R1",
  name: users.lea.name,
};

/**
 * The seeded Worker on Cobalt Facilities with two requests for one
 * Arrival to decide: Adoption leave and Shared parental leave for a
 * Placement expected 27 July 2026, which sara approves together in
 * `parental-leave.spec.ts`. No other spec touches her.
 */
export const placingWorker = {
  id: "01KZHX3E00XEZ1B6V24PDXE4KM",
  name: "Priyanka Nair",
};

/**
 * The seeded Worker, Unallocated in Tonga, with no Working pattern, whom
 * alice, an Administrator and so their Approver, gives one in
 * `working-pattern.spec.ts`. No other spec touches him, and the seed gives
 * him no pattern.
 */
export const patternedWorker = {
  id: "01KFCB6Z00P9WYQPCBDYCNY8PJ",
  name: "Sione Taufa",
};

/**
 * The Account wendy is a Workforce manager of, and the one Worker on it
 * the suite's FGA store knows of: an id Time's Copy doesn't hold, as when
 * FGA hears of a Worker before Time does.
 */
export const workforceManagerOf = payrollManagerOf;
export const unheldWorker = "01KH0000000000000000000W01";

/**
 * The seeded Worker whose Leave year ends the day before the suite's today:
 * Aoife Byrne, Acme Construction's in Ireland, whose Leave year runs from
 * 15 June, with 7 days left of it. The seed leaves her Carry-over unmade,
 * for `carry-over.spec.ts` to run the job and watch it made. No other spec
 * touches her.
 */
export const yearEndingWorker = {
  id: "01KTSZN100ABX9WEK4SJMDDJFA",
  name: "Aoife Byrne",
};

/**
 * alice's own Worker, Unallocated in the United Kingdom, which no seed
 * holds: the suite's database setup adds its Copy by a hand-made `Worker
 * added` through `receive` (`database.ts`), and `fga.ts` makes alice its
 * Owner, as Worker's drain would, so the Administrator has My time off too.
 */
export const administratorsWorker = {
  id: "01KH0000000000000000000A01",
  name: users.alice.name,
};

/**
 * lucia's own Worker, Unallocated in Spain, which no seed holds: the
 * suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), and `fga.ts` makes lucia its Owner.
 * Spain's Policy requires a Timesheet from the fourth Monday before today,
 * and nothing is recorded, so every Working day since is Missing:
 * `my-timesheet.spec.ts` records a week. No other spec touches her.
 */
export const recordingWorker = {
  id: "01KH00000000000000000775R1",
  name: users.lucia.name,
};

/**
 * freja's own Worker, Unallocated in Denmark, which no seed holds: the
 * suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), with Denmark's Policy, setting
 * nothing, and `fga.ts` makes freja its Owner. `scheduling-rules.spec.ts`
 * sets Denmark's Scheduling rules and has her read them on her Balance
 * card. No other spec touches her or Denmark's Policy.
 */
export const schedulingWorker = {
  id: "01KH000000000000000000DK01",
  name: users.freja.name,
};

/**
 * aino's own Worker, Unallocated in Finland, which no seed holds: the
 * suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), and `fga.ts` makes aino its Owner.
 * Finland has no Policy until `rolling-leave.spec.ts` adds one, counting a
 * Type per Rolling period, and has her ask for it. No other spec touches
 * her or Finland's Policy.
 */
export const rollingWorker = {
  id: "01KH00000000000000001193R1",
  name: users.aino.name,
};

/**
 * nora's own Worker, Unallocated in Norway, which no seed holds: the
 * suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), its Service date 1 April 2022, before
 * its Start date of 8 January 2024, and `fga.ts` makes nora its Owner.
 * Norway has no Policy until `steps.spec.ts` adds one, whose Steps she
 * reads on her Balance card. No other spec touches her or Norway's Policy.
 */
export const steppedWorker = {
  id: "01KH00000000000000001221R1",
  name: users.nora.name,
};

/**
 * giulia's own Worker, Unallocated in Italy, which no seed holds: the
 * suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), its Start date 2 September 2024,
 * and closes its 2025, and `fga.ts` makes giulia its Owner. Italy has no Policy until
 * `leave-years.spec.ts` adds one and moves it to the Start date. No other
 * spec touches her or Italy's Policy.
 */
export const ownLeaveYearWorker = {
  id: "01KH00000000000000001232R1",
  name: users.giulia.name,
};

/**
 * kadri's own Worker, Unallocated in Estonia, which no seed holds: the
 * suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), its Start date 8 January 2024, and
 * closes its 2025, and `fga.ts` makes kadri its Owner. Estonia has no Policy
 * until `country-templates.spec.ts` adopts its Country template. No other
 * spec touches her or Estonia's Policy.
 */
export const templateWorker = {
  id: "01KH00000000000000001402R1",
  name: users.kadri.name,
};

/**
 * bruna's own Worker, Unallocated in São Paulo, Brazil, which no seed holds:
 * the suite's database setup adds its Copy by a hand-made `Worker added`
 * through `receive` (`database.ts`), its Start date 8 January 2024, and
 * closes its 2025, and `fga.ts` makes bruna its Owner. Brazil, whose
 * Holidays the seed holds, has no Policy until `calendar-days.spec.ts` adds
 * one. No other spec touches her or Brazil's Policy.
 */
export const calendarDaysWorker = {
  id: "01KH00000000000000001388R1",
  name: users.bruna.name,
};

/**
 * femke's and helen's own Workers, Unallocated in the Netherlands, whose
 * seeded Policy makes their Timesheets Optional, which no seed holds: the
 * suite's database setup adds their Copies by hand-made `Worker added`s
 * through `receive` (`database.ts`), and `fga.ts` makes each its Owner and
 * links them to their Country. No spec but `hr-team-member.spec.ts` touches
 * them.
 */
export const coveredWorker = {
  id: "01KH00000000000000001482C1",
  name: users.femke.name,
};
export const coveringWorker = {
  id: "01KH00000000000000001482H1",
  name: users.helen.name,
};

/**
 * diego's own Worker, added as lucia's is, for `my-timesheet.spec.ts` to
 * record a day of last week and then correct it. No other spec touches him.
 */
export const correctingWorker = {
  id: "01KH00000000000000000775C1",
  name: users.diego.name,
};

/**
 * The seeded Worker whose Copy the suite's database setup Archives, by a
 * hand-made `Worker archived` through `receive` (`database.ts`): Callum
 * Reid, a Plumber on Brightside Homes, so every run starts with one
 * Archived Worker, among tom's, for Show archived.
 */
export const archivedWorker = {
  id: "01KW360H0040WBB0H0W32RDJE3",
  name: "Callum Reid",
};

/**
 * The topic prefix Time's Nudges go under at the stub's broker, as
 * `poc/<stage>`, in the `Nudges` link Playwright's config hands Time.
 */
export const nudgesTopicPrefix = "poc/time-e2e";

export const e2eDatabase = "time_e2e";

/**
 * Time's connection to it, as `time_app` on the local container: the
 * `TimeDatabase` link's properties. `@poc/db/local`'s `appConnection`,
 * which `database.ts` checks it against, as `sst dev`'s link has them.
 */
export const e2eConnection = {
  host: "localhost",
  port: 5433,
  database: e2eDatabase,
  user: "time_app",
  password: "time_app",
  ssl: false,
};

/**
 * The stub's self-signed certificate, made before the suite starts, in a
 * git-ignored folder. The files are `@poc/stub/certificate`'s
 * `certificateFiles`, named here so Playwright's config needn't import it.
 */
export const certificateDir = fileURLToPath(
  new URL("./.certificate/", import.meta.url),
);
export const certificateFile = join(certificateDir, "cert.pem");
export const keyFile = join(certificateDir, "key.pem");

/** Stands in for an `sst.Linkable`'s link: `Resource.<Name>` reads this. */
export function link(properties: object) {
  return JSON.stringify({ ...properties, type: "sst.sst.Linkable" });
}

/**
 * What a process publishing Time's Events needs to reach the stub's Bus:
 * the platform's `Bus` link, EventBridge's endpoint at the stub, which
 * ignores the dummy credentials' signature, and trust in its self-signed
 * certificate. Time's server has it, and so does `npm run carry-over` when
 * `carry-over.spec.ts` runs it.
 */
export const stubBusEnv = {
  SST_RESOURCE_Bus: JSON.stringify({
    name: "poc-time-e2e-Bus",
    arn: "arn:aws:events:eu-west-2:000000000000:event-bus/poc-time-e2e-Bus",
    type: "sst.aws.Bus",
  }),
  AWS_ENDPOINT_URL_EVENTBRIDGE: stubUrl,
  AWS_REGION: "eu-west-2",
  AWS_ACCESS_KEY_ID: "e2e",
  AWS_SECRET_ACCESS_KEY: "e2e",
  NODE_EXTRA_CA_CERTS: certificateFile,
};

/**
 * The suite's own store in the local OpenFGA, beside the platform's `dev`
 * and `e2e` stores in the same container. `e2e/fga.ts` sets it up, empties
 * it and seeds it on every run, with alice its only Administrator.
 */
export const fgaStore = "time-e2e";

/**
 * Where `e2e/fga.ts` writes the store's `TimeFga` link properties (its API
 * URL, store id and model id), for Playwright's config to hand Time.
 * Git-ignored: a fresh Postgres volume gives the store a new id.
 */
export const fgaFile = fileURLToPath(new URL("./.fga.json", import.meta.url));
