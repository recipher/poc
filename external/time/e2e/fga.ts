// Sets the suite's FGA store up before `playwright test`, through the
// vendored `@poc/fga` (ADR 0036): starts the local OpenFGA (and Postgres) if
// they aren't running, makes the `time-e2e` store up to date with the
// platform's model, its fixed tuples among them (`app:time#viewers_of@
// app:worker`, ADR 0065), empties it and seeds it, with alice its only
// Administrator, then writes the other Users' tuples by hand, as Worker's
// and Account's drains would write them (`users` in `config.ts`), and
// writes its ids for Playwright's config. Playwright starts its web servers
// before any global setup, and Time needs the store's id when it starts.
// Runs under `tsx`.
//
//   tsx e2e/fga.ts

import { writeFileSync } from "node:fs";

import { recordCoverage, teamCoverage } from "@poc/fga";
import { resetLocalStore, up } from "@poc/fga/local";

import { seededAccounts } from "../db/seeded-accounts.ts";
import { seededWorkers } from "../db/seeded-workers.ts";
import {
  accountOwnerOf,
  administratorsWorker,
  askingWorker,
  bereavedWorker,
  calendarDaysWorker,
  correctingWorker,
  coveredWorker,
  coveringWorker,
  expectingWorker,
  fgaFile,
  fgaStore,
  hiddenRegionWorker,
  ownLeaveYearWorker,
  ownStepsAccount,
  ownWorker,
  parentalLeaveAccount,
  patternedWorker,
  payrollManagerOf,
  recordingWorker,
  regionWorker,
  rollingWorker,
  schedulingWorker,
  steppedWorker,
  steppingWorker,
  templateWorker,
  unheldWorker,
  users,
  workforceManagerOf,
  yearEndingWorker,
} from "./config.ts";

await up();
const link = await resetLocalStore(fgaStore, [users.alice.email]);

const alice = `user:${users.alice.email}`;
const paula = `user:${users.paula.email}`;
const tom = `user:${users.tom.email}`;
const sanne = `user:${users.sanne.email}`;
const wendy = `user:${users.wendy.email}`;
const kenji = `user:${users.kenji.email}`;
const elena = `user:${users.elena.email}`;
const tyler = `user:${users.tyler.email}`;
const lucia = `user:${users.lucia.email}`;
const diego = `user:${users.diego.email}`;
const sara = `user:${users.sara.email}`;
const rhys = `user:${users.rhys.email}`;
const freja = `user:${users.freja.email}`;
const lea = `user:${users.lea.email}`;
const aino = `user:${users.aino.email}`;
const nora = `user:${users.nora.email}`;
const giulia = `user:${users.giulia.email}`;
const kadri = `user:${users.kadri.email}`;
const bruna = `user:${users.bruna.email}`;
const helen = `user:${users.helen.email}`;
const femke = `user:${users.femke.email}`;
const hana = `user:${users.hana.email}`;
const mei = `user:${users.mei.email}`;
const naoko = `user:${users.naoko.email}`;
const grace = `user:${users.grace.email}`;
const hrTeam = "operations_team:01KH00000000000000001482T1";
const tuples = [
  // alice, the Administrator, owns her own Worker too, on no Account.
  {
    user: alice,
    relation: "owner",
    object: `worker:${administratorsWorker.id}`,
  },
  // Account's drain puts each Account on the platform, so alice, the
  // Administrator, may see how its requests are approved.
  ...seededAccounts.map(({ id }) => ({
    user: "platform:poc",
    relation: "platform",
    object: `account:${id}`,
  })),
  // paula's role on Acme, and Entities for her (ADR 0062). Neither lets her
  // view Worker, so neither lets her view Time.
  {
    user: paula,
    relation: "payroll_manager",
    object: `account:${payrollManagerOf.id}`,
  },
  { user: paula, relation: "payroll_manager", object: "app:entities" },
  // tom owns Brightside Homes, and so may use Account, and Worker's drain
  // puts each of its Workers on it.
  { user: tom, relation: "owner", object: `account:${accountOwnerOf.id}` },
  { user: tom, relation: "member", object: "app:account" },
  ...seededWorkers
    .filter((worker) => worker.accountId === accountOwnerOf.id)
    .map((worker) => ({
      user: `account:${accountOwnerOf.id}`,
      relation: "account",
      object: `worker:${worker.id}`,
    })),
  // sanne owns her own Worker, and so may use Worker, but no Account puts
  // it on one here, so she may view herself alone.
  { user: sanne, relation: "owner", object: `worker:${ownWorker.id}` },
  { user: sanne, relation: "member", object: "app:worker" },
  // kenji owns his own Worker, which Worker's drain puts on tom's Account
  // above, so he may view himself alone, and tom may decide his requests.
  { user: kenji, relation: "owner", object: `worker:${askingWorker.id}` },
  { user: kenji, relation: "member", object: "app:worker" },
  // elena and tyler own their own Workers, which no Account puts on it here,
  // as sanne does hers.
  { user: elena, relation: "owner", object: `worker:${regionWorker.id}` },
  { user: elena, relation: "member", object: "app:worker" },
  { user: tyler, relation: "owner", object: `worker:${hiddenRegionWorker.id}` },
  { user: tyler, relation: "member", object: "app:worker" },
  // lucia and diego own their own Workers, on no Account, so may view
  // themselves alone.
  { user: lucia, relation: "owner", object: `worker:${recordingWorker.id}` },
  { user: lucia, relation: "member", object: "app:worker" },
  { user: diego, relation: "owner", object: `worker:${correctingWorker.id}` },
  { user: diego, relation: "member", object: "app:worker" },
  // freja owns her own Worker, on no Account, so may view herself alone.
  { user: freja, relation: "owner", object: `worker:${schedulingWorker.id}` },
  { user: freja, relation: "member", object: "app:worker" },
  // aino owns her own Worker, on no Account, as freja does hers.
  { user: aino, relation: "owner", object: `worker:${rollingWorker.id}` },
  { user: aino, relation: "member", object: "app:worker" },
  // nora owns her own Worker, on no Account, as freja does hers.
  { user: nora, relation: "owner", object: `worker:${steppedWorker.id}` },
  { user: nora, relation: "member", object: "app:worker" },
  // giulia owns her own Worker, on no Account, as freja does hers.
  {
    user: giulia,
    relation: "owner",
    object: `worker:${ownLeaveYearWorker.id}`,
  },
  { user: giulia, relation: "member", object: "app:worker" },
  // kadri owns her own Worker, on no Account, as freja does hers.
  { user: kadri, relation: "owner", object: `worker:${templateWorker.id}` },
  { user: kadri, relation: "member", object: "app:worker" },
  // bruna owns her own Worker, on no Account, as freja does hers.
  {
    user: bruna,
    relation: "owner",
    object: `worker:${calendarDaysWorker.id}`,
  },
  { user: bruna, relation: "member", object: "app:worker" },
  // sara owns Cobalt Facilities, and so may use Account, and Worker's drain
  // puts each of its Workers on it, rhys's and lea's among them.
  {
    user: sara,
    relation: "owner",
    object: `account:${parentalLeaveAccount.id}`,
  },
  { user: sara, relation: "member", object: "app:account" },
  ...[
    ...seededWorkers
      .filter((worker) => worker.accountId === parentalLeaveAccount.id)
      .map((worker) => worker.id),
    expectingWorker.id,
    bereavedWorker.id,
  ].map((id) => ({
    user: `account:${parentalLeaveAccount.id}`,
    relation: "account",
    object: `worker:${id}`,
  })),
  // rhys owns his own Worker, on sara's Account above, so he may view
  // himself alone, and sara may decide his requests.
  { user: rhys, relation: "owner", object: `worker:${expectingWorker.id}` },
  { user: rhys, relation: "member", object: "app:worker" },
  // lea owns her own Worker, on sara's Account above, as rhys does his.
  { user: lea, relation: "owner", object: `worker:${bereavedWorker.id}` },
  { user: lea, relation: "member", object: "app:worker" },
  // wendy manages Acme's Workers, of whom FGA knows only one Time's Copy
  // doesn't hold.
  {
    user: wendy,
    relation: "workforce_manager",
    object: `account:${workforceManagerOf.id}`,
  },
  { user: wendy, relation: "workforce_manager", object: "app:worker" },
  {
    user: `account:${workforceManagerOf.id}`,
    relation: "account",
    object: `worker:${unheldWorker}`,
  },
  // Worker's drain puts Aoife Byrne on the platform, so alice, the
  // Administrator, manages her time, for `carry-over.spec.ts`.
  {
    user: "platform:poc",
    relation: "platform",
    object: `worker:${yearEndingWorker.id}`,
  },
  // And Sione Taufa, Unallocated, so alice is his Approver, for
  // `working-pattern.spec.ts`.
  {
    user: "platform:poc",
    relation: "platform",
    object: `worker:${patternedWorker.id}`,
  },
  // helen's HR team covers the Netherlands (ADR 0123), as Entities' drain
  // writes it, and Worker's links sanne, femke and helen herself to it.
  { user: helen, relation: "member", object: hrTeam },
  { user: helen, relation: "hr_team_member", object: "app:worker" },
  ...teamCoverage(hrTeam, "hr_team", { country: "NL" }),
  ...[ownWorker, coveredWorker, coveringWorker].flatMap(({ id }) =>
    recordCoverage(`worker:${id}`, { country: "NL", region: "NL-UT" }),
  ),
  // femke and helen own their own Workers, on no Account, as freja does hers.
  { user: femke, relation: "owner", object: `worker:${coveredWorker.id}` },
  { user: femke, relation: "member", object: "app:worker" },
  { user: helen, relation: "owner", object: `worker:${coveringWorker.id}` },
  { user: helen, relation: "member", object: "app:worker" },
  // And helen on the platform, so alice, the Administrator, may override a
  // step of hers.
  {
    user: "platform:poc",
    relation: "platform",
    object: `worker:${coveringWorker.id}`,
  },
  // hana is an HR manager of tom's Account, as the Account App writes it.
  {
    user: hana,
    relation: "hr_manager",
    object: `account:${accountOwnerOf.id}`,
  },
  { user: hana, relation: "hr_manager", object: "app:worker" },
  // mei owns Evergreen Maintenance, as tom does Brightside Homes, naoko is
  // an HR manager of it, and grace owns her own Worker on it.
  { user: mei, relation: "owner", object: `account:${ownStepsAccount.id}` },
  { user: mei, relation: "member", object: "app:account" },
  {
    user: naoko,
    relation: "hr_manager",
    object: `account:${ownStepsAccount.id}`,
  },
  { user: naoko, relation: "hr_manager", object: "app:worker" },
  ...seededWorkers
    .filter((worker) => worker.accountId === ownStepsAccount.id)
    .map((worker) => ({
      user: `account:${ownStepsAccount.id}`,
      relation: "account",
      object: `worker:${worker.id}`,
    })),
  { user: grace, relation: "owner", object: `worker:${steppingWorker.id}` },
  { user: grace, relation: "member", object: "app:worker" },
];

// Through the local OpenFGA's API, which takes no credentials, and at most
// 100 tuples at once.
for (let from = 0; from < tuples.length; from += 100) {
  const written = await fetch(`${link.apiUrl}/stores/${link.storeId}/write`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      authorization_model_id: link.modelId,
      writes: { tuple_keys: tuples.slice(from, from + 100) },
    }),
  });
  if (!written.ok) {
    throw new Error(
      `FGA ${fgaStore}: writing the Users' tuples: ${written.status} ${await written.text()}`,
    );
  }
}

writeFileSync(fgaFile, `${JSON.stringify(link, null, 2)}\n`);
console.log(
  `FGA ${fgaStore}: reset, alice its only Administrator, with alice's, paula's, tom's, sanne's, wendy's, kenji's, elena's, tyler's, lucia's, diego's, sara's, rhys's, freja's, lea's, aino's, nora's, giulia's, kadri's, bruna's, helen's, femke's, mei's, naoko's and grace's tuples and Aoife Byrne's and Sione Taufa's platform, and every Account's`,
);
