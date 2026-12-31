// @vitest-environment node
import type { CheckedCredential } from "@poc/auth/react-router.server";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fakeAsker, type Grants } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { alice } from "@poc/tools/testing";
import { timeSummary } from "@poc/tools/time-home";
import {
  createRequestHandler,
  data,
  type MiddlewareFunction,
  type ServerBuild,
} from "react-router";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { remindCarryOvers } from "../data/carry-over-reminders.server.ts";
import { remindRequirements } from "../data/requirement-reminders.server.ts";
import { createTimesheetData } from "../data/timesheet.server.ts";
import { insertYearlyAddition } from "../data/yearly-additions.server.ts";
import { doesNotCount, noCarryOver, unlimited } from "../lib/policies.ts";
import { loader as rootLoader, middleware } from "../root";
import {
  ownerGrants,
  toolFixtures,
  type Worker,
} from "../test/tool-fixtures.ts";
import { setApprovalWorkflow } from "../test/approval-workflow.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { loader } from "./home-summary";
import { loader as toolsLoader } from "./tools";

// `GET /home` (ADR 0107), run as the built server runs it: behind the
// root's middleware, for the credential Home signs and nothing else.

const homes = "home's";
const shells = "the shell's";

const caller = vi.hoisted(() => ({
  user: { id: "", name: "", email: "" },
  grants: {} as Grants,
  unavailable: false,
}));

vi.mock("../lib/auth.server", async (original) => {
  const { auth } = await original<typeof import("../lib/auth.server")>();
  const named = (): Promise<CheckedCredential> =>
    Promise.resolve({ kind: "user", sid: "sid-1", user: caller.user });
  return {
    auth: {
      ...auth,
      checkHomeCredential: (credential: string): Promise<CheckedCredential> =>
        credential === homes
          ? named()
          : credential === "unconfigured"
            ? auth.checkHomeCredential(credential)
            : Promise.resolve({ kind: "refused", reason: "assertion" }),
      checkCredential: (credential: string): Promise<CheckedCredential> =>
        credential === shells
          ? named()
          : Promise.resolve({ kind: "refused", reason: "assertion" }),
    },
  };
});
vi.mock("../lib/db.server", async () => {
  const db = await testDb<DB>();
  return { timeDb: () => db };
});
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: {
    asker: () => fakeAsker(caller.grants, { unavailable: caller.unavailable }),
  },
}));
vi.mock("../lib/publisher.server", async () => {
  const { memoryPublisher } = await import("@poc/events/server");
  return { publisher: memoryPublisher() };
});

function timeServer() {
  const page = () => null;
  type RouteModule = NonNullable<ServerBuild["routes"][string]>["module"];
  const route = (id: string, path: string, module: object) => ({
    id,
    parentId: "root",
    path,
    module: module as RouteModule,
  });
  const build: ServerBuild = {
    entry: {
      module: {
        default: (_request, status, headers, { staticHandlerContext }) =>
          Response.json(
            { loaderData: staticHandlerContext.loaderData },
            { status, headers },
          ),
        handleError: (error) => console.error(error),
      },
    },
    routes: {
      root: {
        id: "root",
        path: "",
        module: {
          default: page,
          middleware: middleware as MiddlewareFunction<Response>[],
          loader: rootLoader as RouteModule["loader"],
        },
      },
      home: route("home", "home", { loader }),
      tools: route("tools", "tools", { loader: toolsLoader }),
      page: route("page", "*", {
        default: page,
        loader: () => {
          throw data(null, { status: 404 });
        },
      }),
    },
    assets: {
      entry: { imports: [], module: "" },
      routes: {},
      url: "",
      version: "",
    },
    publicPath: "/",
    assetsBuildDirectory: "",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "initial", manifestPath: "/__manifest" },
  };
  return createRequestHandler(build, "test");
}

const server = timeServer();

async function ask(path: string, headers: Record<string, string> = {}) {
  const response = await server(
    new Request(`https://time.test${path}`, { headers }),
  );
  return { status: response.status, text: await response.text() };
}

/**
 * `GET /home` on `today`, with Home's credential for the User who owns
 * `worker`'s Worker, if any, with `grants` besides, and `query`.
 */
async function homeFor(
  worker: Worker | undefined,
  today: string,
  { grants = {}, query = "" }: { grants?: Grants; query?: string } = {},
) {
  vi.stubEnv("TIME_TODAY", today);
  caller.user = worker
    ? { id: `auth0|${worker.id}`, name: worker.name, email: worker.email }
    : alice;
  caller.grants = { ...grants };
  for (const [object, held] of Object.entries(
    worker ? ownerGrants(worker) : {},
  )) {
    caller.grants[object] = [...held, ...(grants[object] ?? [])];
  }
  const { status, text } = await ask(`/home${query}`, {
    [credentialHeader]: homes,
  });
  const body = JSON.parse(text) as unknown;
  // Home reads each answer by this, and drops what it doesn't name.
  if (status === 200) expect(timeSummary.parse(body)).toEqual(body);
  return { status, body };
}

const fixtures = await toolFixtures();

beforeEach(() => {
  caller.user = alice;
  caller.grants = {};
  caller.unavailable = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /home, to anyone but Home", () => {
  it.each(["/home", "/home/", "/HOME", "/%68ome"])(
    "refuses %s without a credential, a Session cookie or not, with no redirect to sign in",
    async (path) => {
      for (const headers of [undefined, { Cookie: "poc_time=a-session" }]) {
        const { status, text } = await ask(path, headers);

        expect({ status, body: JSON.parse(text) }).toEqual({
          status: 401,
          body: { error: "credential" },
        });
      }
    },
  );

  it("refuses the Shell's credential, and one that doesn't check out, saying why in the log alone", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const credential of [shells, "a.b.c"]) {
      const { status, text } = await ask("/home", {
        [credentialHeader]: credential,
      });

      expect({ status, body: JSON.parse(text) }).toEqual({
        status: 401,
        body: { error: "credential" },
      });
    }
    expect(warn).toHaveBeenCalledWith(
      "time's /home refused a credential: assertion.",
    );
  });

  it("answers 503 while Time has no key of Home's to check one with, as the User needn't sign in again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const { status, text } = await ask("/home", {
      [credentialHeader]: "unconfigured",
    });

    expect({ status, body: JSON.parse(text) }).toEqual({
      status: 503,
      body: { error: "unavailable" },
    });
  });

  it.each(["/home.data", "/home/more", "/home%2F", "/"])(
    "takes %s for a page's, where Home's credential is no Session",
    async (path) => {
      const { text } = await ask(path, { [credentialHeader]: homes });

      expect(text).toContain("Sign-in isn't configured");
      expect(text).not.toContain(alice.email);
    },
  );

  it("leaves Time's Tools refusing Home's credential", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect((await ask("/tools", { [credentialHeader]: homes })).status).toBe(
      401,
    );
    expect((await ask("/tools", { [credentialHeader]: shells })).status).toBe(
      403,
    );
  });
});

describe("GET /home, when FGA doesn't answer", () => {
  it("answers 503, never as if the User owned no Worker", async () => {
    const worker = await fixtures.aWorker();
    caller.unavailable = true;

    expect(await homeFor(worker, "2026-06-15")).toEqual({
      status: 503,
      body: { error: "unavailable" },
    });
  });
});

describe("GET /home, for a User with no Worker of their own in use", () => {
  it("leaves `worker` out for a User who owns none", async () => {
    expect(await homeFor(undefined, "2026-06-15")).toEqual({
      status: 200,
      body: {},
    });
  });

  it("leaves `worker` out for one whose Worker is Archived", async () => {
    const worker = await fixtures.aWorker();
    await fixtures.archived(worker);

    expect(await homeFor(worker, "2026-06-15")).toEqual({
      status: 200,
      body: {},
    });
  });
});

// A Worker of a case's own is in Tonga unless it moves them: Monday to
// Friday, no Holidays, and the Default Policy, whose Timesheet is Off.
// Today is Monday 15 June 2026 unless a case says.

const today = "2026-06-15";
const { owner, policies, approver, timeOffOf } = fixtures;

let annual: { id: string };
let flexi: { id: string };
let sickness: { id: string };
let caring: { id: string };

/** The Worker's part of `GET /home` on `on`. */
async function summaryOf(worker: Worker, on = today) {
  const { status, body } = await homeFor(worker, on);
  expect(status).toBe(200);
  return (body as { worker: Record<string, unknown> }).worker;
}

/** The Countries whose Policies the cases set. */
type CaseCountry = "BE" | "PT" | "LA" | "BT" | "MV" | "SV" | "FJ" | "TV" | "NU";

/** Moves `worker` to `country`, and `also`, in Time's Copy. */
const moved = (
  worker: Worker,
  country: CaseCountry,
  also: { payGroupId?: string; leavingDate?: string } = {},
) =>
  owner
    .updateTable("workerCopies")
    .set({ country, ...also })
    .where("id", "=", worker.id)
    .execute();

/** Adds `country`'s Policy, resolving to its id. */
async function policyOf(country: CaseCountry) {
  const added = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error(`${country}'s Policy was refused`);
  return added.value.id;
}

beforeAll(async () => {
  const leaveYearly = {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      allowance: 25,
      carryOver: {
        tiers: [{ cap: 5, expiryMonths: 6 }],
        deficitCarries: false,
        protectedBy: [],
      },
    },
  } as const;
  annual = await fixtures.offered("Annual leave", "leave", leaveYearly);
  flexi = await fixtures.offered("Flexi leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      unit: "hours",
      allowance: 40 * 60,
      carryOver: noCarryOver,
    },
  });
  sickness = await fixtures.offered("Sickness", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  });
  caring = await fixtures.offered("Carer's leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "rolling",
      unit: "days",
      allowance: 5,
      length: { count: 12, unit: "months" },
      runs: "backward",
      proRate: true,
    },
  });
  await fixtures.offered("Parental leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "arrival",
      unit: "weeks",
      allowance: 52,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
      mostBlocks: 1,
    },
  });
  await fixtures.offered("Bereavement", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "occasion",
      unit: "days",
      proRate: false,
      gives: { allowance: 5, deadline: null, mostBlocks: null },
    },
  });

  // Portugal's Annual leave needs 2 weeks in one go between 1 May and 30
  // September: the last start in 2026 is Thursday 17 September, so it's
  // reminded of from Thursday 20 August.
  const portugal = await policyOf("PT");
  await policies.setPolicyType(
    portugal,
    annual.id,
    {
      ...leaveYearly,
      counting: {
        ...leaveYearly.counting,
        schedulingRules: [
          {
            kind: "requirement",
            id: "01JREQUIREMENT0000000000PT",
            length: { amount: 2, unit: "weeks" },
            season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
          },
        ],
      },
    },
    setUpDay,
  );
  // Fiji's Annual leave is a week at most in one go.
  await policies.setPolicyType(
    await policyOf("FJ"),
    annual.id,
    {
      ...leaveYearly,
      counting: {
        ...leaveYearly.counting,
        schedulingRules: [
          {
            kind: "mostInOneBlock",
            length: { amount: 5, unit: "days" },
          },
        ],
      },
    },
    setUpDay,
  );
  await policies.setHolidays(
    await policyOf("BT"),
    { kind: "floating", typeId: annual.id },
    today,
  );
  await policies.setTimesheet(await policyOf("MV"), {
    state: "required",
    from: "2026-06-08",
  });
  await policies.setTimesheet(await policyOf("SV"), { state: "optional" });

  // Laos and Bhutan have the same Holidays, and Laos a Legal Entity.
  for (const country of ["LA", "BT"]) {
    await owner
      .insertInto("holidayCountryYears")
      .values({
        country,
        year: 2026,
        version: 1,
        holidays: JSON.stringify([
          { name: "River Day", date: "2026-07-01", regions: [] },
          { name: "Saturday Day", date: "2026-07-04", regions: [] },
          { name: "Province Day", date: "2026-07-08", regions: ["LA-VT"] },
          { name: "Worked Day", date: "2026-07-15", regions: [] },
        ]),
      })
      .execute();
  }
  await owner
    .insertInto("legalEntityCopies")
    .values({
      id: "01KH0000000000000000LE0001",
      legalName: "Mekong Ltd",
      country: "LA",
      accountId: null,
      archived: false,
      version: 1,
      closures: JSON.stringify([
        { date: "2026-07-16", name: "Stocktake" },
        { date: "2026-07-17" },
      ]),
      workedHolidays: JSON.stringify(["2026-07-15"]),
    })
    .execute();
  await owner
    .insertInto("payGroupCopies")
    .values({
      id: "01KH0000000000000000PG0001",
      name: "Monthly",
      legalEntityId: "01KH0000000000000000LE0001",
      archived: false,
      version: 1,
    })
    .execute();
});

async function leave(
  worker: Worker,
  typeId: string,
  firstDay: string,
  lastDay: string,
  { approve = false }: { approve?: boolean } = {},
) {
  const { id } = await fixtures.added(
    worker,
    { typeId, firstDay, lastDay },
    today,
  );
  if (approve) await fixtures.approved(worker, id, today);
  return id;
}

async function offSick(worker: Worker, firstDay: string) {
  const added = await timeOffOf(worker).addOpenAbsence(
    {
      workerId: worker.id,
      typeId: sickness.id,
      firstDay,
      startsAfternoon: false,
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value.id;
}

describe("GET /home's worker: Balances", () => {
  it("gives each Type counted per Leave year, in its unit, with what's booked and Requested, and no other Type", async () => {
    const worker = await fixtures.aWorker();
    await leave(worker, annual.id, "2026-06-08", "2026-06-09", {
      approve: true,
    });
    await leave(worker, annual.id, "2026-07-20", "2026-07-24", {
      approve: true,
    });
    await leave(worker, annual.id, "2026-10-05", "2026-10-07");
    await leave(worker, flexi.id, "2026-08-03", "2026-08-03");
    await leave(worker, caring.id, "2026-08-04", "2026-08-04");

    expect((await summaryOf(worker)).balances).toEqual([
      {
        typeId: annual.id,
        typeName: "Annual leave",
        unit: "days",
        remaining: 15,
        booked: 5,
        requested: 3,
      },
      // In minutes: 40h, less a day of 8h.
      {
        typeId: flexi.id,
        typeName: "Flexi leave",
        unit: "hours",
        remaining: 1920,
        booked: 0,
        requested: 480,
      },
    ]);
  });
});

describe("GET /home, for a Worker with a Yearly addition", () => {
  it("counts it in what's remaining", async () => {
    const worker = await fixtures.aWorker();
    await fixtures.db.transaction().execute((trx) =>
      insertYearlyAddition(
        trx,
        {
          workerId: worker.id,
          typeId: annual.id,
          country: "TO",
          days: 5,
          firstYearStart: "2026-01-01",
          lastYearStart: null,
          reason: "Extra days by law",
        },
        alice,
      ),
    );
    expect((await summaryOf(worker)).balances).toContainEqual(
      expect.objectContaining({ typeId: annual.id, remaining: 30 }),
    );
  });
});

describe("GET /home, for a joiner given an amount for each full month", () => {
  it("counts it in what's remaining, as get_my_time_off does", async () => {
    const worker = await aWorkerOn(await anAccount());
    await moved(worker, "NU");
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2026-07-01" })
      .where("id", "=", worker.id)
      .execute();
    await policies.setPolicyType(
      await policyOf("NU"),
      annual.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          allowance: 22,
          wholeFirstYear: false,
          firstYearByMonth: { amount: 2, most: 20 },
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    // Six full months of 2 days, where a share of 22 is 11.5.
    expect((await summaryOf(worker, "2026-09-01")).balances).toContainEqual(
      expect.objectContaining({ typeId: annual.id, remaining: 12 }),
    );
    expect(
      await fixtures
        .toolsForOwner(worker, "2026-09-01")
        .run("get_my_time_off", {}),
    ).toMatchObject({
      result: {
        balances: {
          items: expect.arrayContaining([
            expect.objectContaining({
              typeId: annual.id,
              entitlement: 12,
              left: 12,
            }),
          ]) as unknown,
        },
      },
    });
  });
});

describe("GET /home, for leave taken only from the next Leave year", () => {
  it("counts none of what this Leave year earns in what's remaining", async () => {
    const worker = await aWorkerOn(await anAccount());
    await moved(worker, "BE");
    await policies.setPolicyType(
      await policyOf("BE"),
      annual.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          allowance: 20,
          accrual: "monthly",
          canBeTaken: "nextYear",
          carryOver: {
            ...noCarryOver,
            tiers: [{ cap: unlimited, expiryMonths: 12 }],
          },
        },
      },
      setUpDay,
    );
    expect((await summaryOf(worker)).balances).toContainEqual(
      expect.objectContaining({ typeId: annual.id, remaining: 0 }),
    );
    await leave(worker, annual.id, "2026-07-06", "2026-07-07");
    expect((await summaryOf(worker)).balances).toContainEqual(
      expect.objectContaining({ typeId: annual.id, remaining: -2 }),
    );
  });
});

describe("GET /home, for leave in calendar days", () => {
  it("says it's in them, in a Balance and in a request to decide", async () => {
    const acme = await anAccount();
    const worker = await aWorkerOn(acme);
    await moved(worker, "TV");
    await policies.setPolicyType(
      await policyOf("TV"),
      annual.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 30,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    // Friday 3 to Monday 6 July 2026: four days, the weekend among them.
    await leave(worker, annual.id, "2026-07-03", "2026-07-06");

    expect((await summaryOf(worker)).balances).toContainEqual({
      typeId: annual.id,
      typeName: "Annual leave",
      unit: "calendarDays",
      remaining: 26,
      booked: 0,
      requested: 4,
    });
    const { manager } = await managerHome(managing([acme], [worker]));
    expect(manager!.leaveToDecide.items).toMatchObject([
      { unit: "calendarDays", amount: 4 },
    ]);
  });
});

/** The kinds the default's one step names. */
const anyApprover = [
  "workforce_manager",
  "hr_manager",
  "account_owner",
  "hr_team",
];

describe("GET /home's worker: Coming up", () => {
  it("gives Time off in every Standing state, in date order, from what's on today to 60 days on", async () => {
    const worker = await fixtures.aWorker();
    const requested = await leave(
      worker,
      annual.id,
      "2026-07-06",
      "2026-07-07",
    );
    const approved = await leave(
      worker,
      annual.id,
      "2026-06-22",
      "2026-06-23",
      { approve: true },
    );
    const sick = await offSick(worker, "2026-06-12");
    // Friday 14 August is the 60th day; the Monday after is past it.
    const last = await leave(worker, caring.id, "2026-08-14", "2026-08-14");
    await leave(worker, annual.id, "2026-08-17", "2026-08-18");
    // Gone, and called off.
    await leave(worker, annual.id, "2026-06-02", "2026-06-03");
    const withdrawn = await leave(
      worker,
      annual.id,
      "2026-07-13",
      "2026-07-13",
    );
    await timeOffOf(worker).cancelOwnTimeOff(
      { id: withdrawn, workerId: worker.id },
      today,
    );

    const whole = { startsAfternoon: false, endsMorning: false };
    expect((await summaryOf(worker)).comingUp).toEqual({
      items: [
        {
          kind: "timeOff",
          id: sick,
          typeName: "Sickness",
          state: "recorded",
          firstDay: "2026-06-12",
          lastDay: null,
          ...whole,
        },
        {
          kind: "timeOff",
          id: approved,
          typeName: "Annual leave",
          state: "approved",
          firstDay: "2026-06-22",
          lastDay: "2026-06-23",
          ...whole,
        },
        {
          kind: "timeOff",
          id: requested,
          typeName: "Annual leave",
          state: "requested",
          waitsFor: anyApprover,
          firstDay: "2026-07-06",
          lastDay: "2026-07-07",
          ...whole,
        },
        {
          kind: "timeOff",
          id: last,
          typeName: "Carer's leave",
          state: "requested",
          waitsFor: anyApprover,
          firstDay: "2026-08-14",
          lastDay: "2026-08-14",
          ...whole,
        },
      ],
      hasMore: false,
    });
  });

  it("puts in the Fixed Holidays and Closures they'd have worked, without a Worked Holiday", async () => {
    const worker = await fixtures.aWorker();
    await moved(worker, "LA", { payGroupId: "01KH0000000000000000PG0001" });
    await leave(worker, annual.id, "2026-07-06", "2026-07-07");

    expect((await summaryOf(worker)).comingUp).toEqual({
      items: [
        { kind: "holiday", date: "2026-07-01", name: "River Day" },
        expect.objectContaining({ kind: "timeOff", firstDay: "2026-07-06" }),
        { kind: "closure", date: "2026-07-16", name: "Stocktake" },
        { kind: "closure", date: "2026-07-17", name: null },
      ],
      hasMore: false,
    });
  });

  it("leaves out days off after their Leaving date", async () => {
    const worker = await fixtures.aWorker();
    await moved(worker, "LA", {
      payGroupId: "01KH0000000000000000PG0001",
      leavingDate: "2026-07-16",
    });

    expect((await summaryOf(worker)).comingUp).toEqual({
      items: [
        expect.objectContaining({ date: "2026-07-01" }),
        expect.objectContaining({ date: "2026-07-16" }),
      ],
      hasMore: false,
    });
  });

  it("leaves out Floating Holidays", async () => {
    const worker = await fixtures.aWorker();
    await moved(worker, "BT");

    expect((await summaryOf(worker)).comingUp).toEqual({
      items: [],
      hasMore: false,
    });
  });

  it("holds the first 5, and says there are more", async () => {
    const worker = await fixtures.aWorker();
    const days = ["22", "24", "26", "29", "30"].map((day) => `2026-06-${day}`);
    for (const day of days) await leave(worker, annual.id, day, day);

    expect((await summaryOf(worker)).comingUp).toMatchObject({
      hasMore: false,
    });
    await leave(worker, annual.id, "2026-07-02", "2026-07-02");
    expect((await summaryOf(worker)).comingUp).toEqual({
      items: days.map((firstDay) => expect.objectContaining({ firstDay })),
      hasMore: true,
    });
  });
});

describe("GET /home's worker: Timesheet", () => {
  // Thursday 18 June 2026. Thursday isn't over everywhere, so neither it
  // nor any day after may be Missing, and Wednesday, over from midday UTC,
  // is always recorded here.
  const thursday = "2026-06-18";
  const nine = [{ start: "09:00", end: "17:00" }];

  const recorded = async (
    worker: Worker,
    date: string,
    { stretches = nine, notWorked = false } = {},
  ) => {
    const saved = await createTimesheetData(
      fixtures.db,
      fixtures.alice,
      memoryPublisher(),
    ).saveDay(
      { workerId: worker.id, date, stretches, notWorked, version: 0 },
      new Date(`${thursday}T09:00:00Z`),
    );
    if (!saved.ok) throw new Error(`Refused: ${JSON.stringify(saved)}`);
  };

  it("counts this week's days recorded, Expected and Missing, every Missing day, and says how today stands", async () => {
    const worker = await fixtures.aWorker();
    await moved(worker, "MV");
    // Required from Monday 8 June: Thursday 11 and Friday 12 are Missing,
    // and Tuesday 16.
    for (const date of ["08", "09", "15"]) {
      await recorded(worker, `2026-06-${date}`);
    }
    await recorded(worker, "2026-06-10", { stretches: [], notWorked: true });
    await recorded(worker, "2026-06-17", { stretches: [], notWorked: true });
    await leave(worker, annual.id, "2026-06-19", "2026-06-19");

    expect(await summaryOf(worker, thursday)).toMatchObject({
      attention: { missingTimesheetDays: 3 },
      timesheet: {
        recordedDays: 2,
        expectedDays: 4,
        missingDays: 1,
        today: "notRecorded",
      },
    });

    await recorded(worker, thursday);
    expect((await summaryOf(worker, thursday)).timesheet).toMatchObject({
      recordedDays: 3,
      today: "recorded",
    });
  });

  it("says when today is Not worked, or expects nothing", async () => {
    const notWorked = await fixtures.aWorker();
    const off = await fixtures.aWorker();
    await moved(notWorked, "MV");
    await moved(off, "MV");
    await recorded(notWorked, thursday, { stretches: [], notWorked: true });
    await leave(off, annual.id, thursday, thursday);

    expect((await summaryOf(notWorked, thursday)).timesheet).toMatchObject({
      today: "notWorked",
    });
    expect((await summaryOf(off, thursday)).timesheet).toMatchObject({
      today: "nothingExpected",
    });
  });

  it("has no Missing days while it's Optional", async () => {
    const worker = await fixtures.aWorker();
    await moved(worker, "SV");

    expect(await summaryOf(worker, thursday)).toMatchObject({
      attention: { missingTimesheetDays: 0 },
      timesheet: {
        recordedDays: 0,
        expectedDays: 5,
        missingDays: 0,
        today: "notRecorded",
      },
    });
  });

  it("is null while it's Off, even with days recorded before", async () => {
    const worker = await fixtures.aWorker();
    await moved(worker, "MV");
    await recorded(worker, "2026-06-15");
    await moved(worker, "LA");

    expect(await summaryOf(worker, thursday)).toMatchObject({
      attention: { missingTimesheetDays: 0 },
      timesheet: null,
    });
  });
});

describe("GET /home's worker: what needs their attention", () => {
  const nothing = {
    missingTimesheetDays: 0,
    openAbsences: 0,
    expiringCarryOvers: 0,
    unbookedRequirements: 0,
  };

  it("is all nothing for a Worker with nothing to do, Requested Leave or not", async () => {
    const worker = await fixtures.aWorker();
    await leave(worker, annual.id, "2026-07-06", "2026-07-07");

    expect((await summaryOf(worker)).attention).toEqual(nothing);
  });

  it("counts Open Absence, and none once it has an end date", async () => {
    const worker = await fixtures.aWorker();
    const id = await offSick(worker, "2026-06-12");
    expect((await summaryOf(worker)).attention).toEqual({
      ...nothing,
      openAbsences: 1,
    });

    const ended = await approver.endOpenAbsence(
      { id, workerId: worker.id, lastDay: today, endsMorning: false },
      today,
    );
    expect(ended).toMatchObject({ ok: true });
    expect((await summaryOf(worker)).attention).toEqual(nothing);
  });

  /** 5 days of Annual leave carried into 2026, `worker`'s to use by 30 June. */
  async function carried(worker: Worker) {
    const id = newId();
    await fixtures.db
      .insertInto("carryOvers")
      .values({
        id,
        workerId: worker.id,
        typeId: annual.id,
        yearFirstDay: "2025-01-01",
        yearLastDay: "2025-12-31",
        anchor: "2026-01-01",
        deficitCarries: false,
        allowance: 25,
        leftOver: 5,
        deficit: 0,
      })
      .execute();
    await fixtures.db
      .insertInto("carryOverTierParts")
      .values({
        carryOverId: id,
        tier: 1,
        cap: "5",
        expiryMonths: 6,
        useBy: "2026-06-30",
        days: "5",
      })
      .execute();
  }

  it("counts a Carry-over from 28 days before it lapses until it does, reminded of or not", async () => {
    const worker = await fixtures.aWorker();
    await carried(worker);
    const attention = async (on: string) =>
      (await summaryOf(worker, on)).attention;

    // Tuesday 2 June is 28 days before.
    expect(await attention("2026-06-01")).toEqual(nothing);
    expect(await attention("2026-06-02")).toEqual({
      ...nothing,
      expiringCarryOvers: 1,
    });
    expect(await remindCarryOvers(fixtures.db, today)).toBe(1);
    expect(await attention("2026-06-30")).toEqual({
      ...nothing,
      expiringCarryOvers: 1,
    });
    expect(await attention("2026-07-01")).toEqual(nothing);
  });

  it("counts no Carry-over that Standing Time off uses up in time, nor anyone else's", async () => {
    const worker = await fixtures.aWorker();
    const other = await fixtures.aWorker();
    await carried(worker);
    expect((await summaryOf(other)).attention).toEqual(nothing);

    await leave(worker, annual.id, "2026-06-22", "2026-06-26");
    expect((await summaryOf(worker)).attention).toEqual(nothing);
  });

  it("counts a Requirement not yet booked from 28 days before its last start, reminded of or not, until it's booked", async () => {
    const worker = await fixtures.aWorker();
    await moved(worker, "PT");
    const attention = async (on: string) =>
      (await summaryOf(worker, on)).attention;

    expect(await attention("2026-08-19")).toEqual(nothing);
    expect(await attention("2026-08-20")).toEqual({
      ...nothing,
      unbookedRequirements: 1,
    });
    // Theirs, and each seeded Worker's in Portugal.
    expect(await remindRequirements(fixtures.db, "2026-08-20")).toBe(
      1 + seededWorkers.filter(({ country }) => country === "PT").length,
    );
    expect(await attention("2026-09-17")).toEqual({
      ...nothing,
      unbookedRequirements: 1,
    });
    expect(await attention("2026-09-18")).toEqual(nothing);

    await leave(worker, annual.id, "2026-09-07", "2026-09-18");
    expect(await attention("2026-08-20")).toEqual(nothing);
  });
});

// What a Workforce manager or an Account Owner is shown of the Workers of
// the Accounts they manage, each case's Accounts and Workers its own.

let accountsMade = 0;

/** An Account of the case's own, in Time's Copy. */
async function anAccount({ archived = false } = {}) {
  accountsMade += 1;
  const number = String(accountsMade).padStart(4, "0");
  const account = {
    id: `01KH0000000000000000AC${number}`,
    name: `Account ${number}`,
  };
  await owner
    .insertInto("accountCopies")
    .values({ ...account, country: "TO", archived, version: 1 })
    .execute();
  return account;
}

type Account = Awaited<ReturnType<typeof anAccount>>;

/** A Worker of the case's own on `account`, in `country` if given. */
async function aWorkerOn(account: Account, country?: CaseCountry) {
  const worker = await fixtures.aWorker();
  await owner
    .updateTable("workerCopies")
    .set({ accountId: account.id, ...(country && { country }) })
    .where("id", "=", worker.id)
    .execute();
  return worker;
}

/** What FGA grants a Workforce manager of `accounts`, whose Workers are `workers`. */
function managing(accounts: Account[], workers: Worker[]): Grants {
  return Object.fromEntries([
    ...accounts.map(({ id }) => [
      `account:${id}`,
      ["can_view", "can_view_workers"],
    ]),
    ...workers.map(({ id }) => [
      `worker:${id}`,
      ["can_view", "can_manage_time", "can_approve_as_workforce_manager"],
    ]),
  ]) as Grants;
}

interface Covered {
  attention: Record<string, unknown>;
  leaveToDecide: { items: Record<string, unknown>[]; hasMore: boolean };
  whosOff: {
    today: Record<string, unknown>[];
    upcoming: { items: Record<string, unknown>[]; hasMore: boolean };
  };
}

interface Managed extends Covered {
  account: string | null;
}

/** `GET /home`'s parts for a manager with `grants`, who owns `own`'s Worker if given. */
async function managerHome(
  grants: Grants,
  {
    own,
    on = today,
    account,
  }: { own?: Worker; on?: string; account?: string } = {},
) {
  const { status, body } = await homeFor(own, on, {
    grants,
    query: account === undefined ? "" : `?account=${account}`,
  });
  expect(status).toBe(200);
  return body as { worker?: unknown; manager?: Managed };
}

const nothingCovered = {
  attention: {
    requestedLeave: 0,
    missingTimesheetDays: 0,
    openAbsences: { count: 0, workerId: null },
    unbookedRequirements: 0,
  },
  leaveToDecide: { items: [], hasMore: false },
  whosOff: { today: [], upcoming: { items: [], hasMore: false } },
};

const nothingToDo = { account: null, ...nothingCovered };

/** The Workers `items` are of. */
const workersOf = (items: readonly Record<string, unknown>[]) =>
  items.map(({ workerId }) => workerId);

describe("GET /home's manager: who has one", () => {
  it("gives a User who is both a Worker and a manager both parts", async () => {
    const acme = await anAccount();
    const own = await fixtures.aWorker();

    const home = await managerHome(managing([acme], []), { own });

    expect(Object.keys(home).sort()).toEqual(["manager", "worker"]);
    expect(home.manager).toEqual(nothingToDo);
  });

  it("leaves it out for a Worker alone, a Payroll manager, and one whose every Account is Archived", async () => {
    const own = await fixtures.aWorker();
    const acme = await anAccount();
    const gone = await anAccount({ archived: true });

    expect(await managerHome({}, { own })).not.toHaveProperty("manager");
    expect(await managerHome({ [`account:${acme.id}`]: ["can_view"] })).toEqual(
      {},
    );
    expect(
      await managerHome(managing([gone], [await aWorkerOn(gone)])),
    ).toEqual({});
  });
});

describe("GET /home's manager: ?account=", () => {
  it("keeps to one Account they manage, and to every one for any other, never moving `worker`", async () => {
    const [acme, bolt, others] = [
      await anAccount(),
      await anAccount(),
      await anAccount(),
    ];
    const gone = await anAccount({ archived: true });
    const ada = await aWorkerOn(acme);
    const ben = await aWorkerOn(bolt);
    const cat = await aWorkerOn(gone);
    const own = await aWorkerOn(bolt);
    for (const worker of [ada, ben, cat, own]) {
      await leave(worker, annual.id, "2026-07-06", "2026-07-07");
      await leave(worker, annual.id, "2026-06-22", "2026-06-23", {
        approve: true,
      });
      await offSick(worker, "2026-06-12");
    }
    const grants = managing([acme, bolt, gone], [ada, ben, cat, own]);

    const all = await managerHome(grants, { own });
    expect(all.manager!.account).toBeNull();
    expect(workersOf(all.manager!.leaveToDecide.items)).toEqual([
      ada.id,
      ben.id,
    ]);
    expect(all.manager!.attention).toMatchObject({
      requestedLeave: 2,
      openAbsences: { count: 2, workerId: null },
    });
    expect(workersOf(all.manager!.whosOff.today)).toEqual([
      ada.id,
      ben.id,
      own.id,
    ]);

    const scoped = await managerHome(grants, { own, account: acme.id });
    expect(scoped.manager!.account).toBe(acme.id);
    expect(workersOf(scoped.manager!.leaveToDecide.items)).toEqual([ada.id]);
    expect(scoped.manager!.attention).toMatchObject({
      requestedLeave: 1,
      openAbsences: { count: 1, workerId: ada.id },
    });
    expect(workersOf(scoped.manager!.whosOff.today)).toEqual([ada.id]);
    expect(workersOf(scoped.manager!.whosOff.upcoming.items)).toEqual([ada.id]);
    expect(scoped.worker).toEqual(all.worker);

    // Unknown, not theirs, Archived, and empty.
    for (const account of ["nope", others.id, gone.id, ""]) {
      expect(await managerHome(grants, { own, account })).toEqual(all);
    }
  });

  it("shows nobody FGA doesn't say they manage, though the Copy has them on the Account", async () => {
    const acme = await anAccount();
    const moved = await aWorkerOn(acme);
    await leave(moved, annual.id, "2026-07-06", "2026-07-07");
    await offSick(moved, "2026-06-12");

    expect((await managerHome(managing([acme], []))).manager).toEqual(
      nothingToDo,
    );
  });
});

describe("GET /home's manager: what needs attention", () => {
  it("counts Missing days over 4 weeks and Requirements to book, never the User's own", async () => {
    const acme = await anAccount();
    const keeper = await aWorkerOn(acme, "MV");
    const owing = await aWorkerOn(acme, "PT");
    const own = await aWorkerOn(acme, "MV");
    const grants = managing([acme], [keeper, owing, own]);

    // Required from Monday 8 June: Monday 22 June to Friday 17 July.
    expect(
      (await managerHome(grants, { own, on: "2026-07-20" })).manager!.attention,
    ).toEqual({ ...nothingToDo.attention, missingTimesheetDays: 20 });
    // Its last start is 17 September.
    expect(
      (await managerHome(grants, { own: keeper, on: "2026-08-20" })).manager!
        .attention,
    ).toMatchObject({ unbookedRequirements: 1 });
    expect(
      (await managerHome(grants, { own: owing, on: "2026-08-20" })).manager!
        .attention,
    ).toMatchObject({ unbookedRequirements: 0 });
  });

  it("counts nothing of the User's own Worker, whom Who's off still shows", async () => {
    const acme = await anAccount();
    const own = await aWorkerOn(acme, "MV");
    await leave(own, annual.id, "2026-07-06", "2026-07-07");
    await offSick(own, "2026-06-12");

    const { manager } = await managerHome(managing([acme], [own]), { own });

    expect(manager).toMatchObject({
      attention: nothingToDo.attention,
      leaveToDecide: nothingToDo.leaveToDecide,
    });
    expect(workersOf(manager!.whosOff.today)).toEqual([own.id]);
  });

  it("leaves Archived Workers out of everything", async () => {
    const acme = await anAccount();
    const gone = [await aWorkerOn(acme, "MV"), await aWorkerOn(acme, "PT")];
    for (const worker of gone) {
      await leave(worker, annual.id, "2026-08-24", "2026-08-25");
      await leave(worker, annual.id, "2026-08-26", "2026-08-26", {
        approve: true,
      });
      await offSick(worker, "2026-06-12");
      await fixtures.archived(worker);
    }

    expect(
      (await managerHome(managing([acme], gone), { on: "2026-08-20" })).manager,
    ).toEqual(nothingToDo);
  });
});

const byManagerThenHr = [
  { approvers: [{ kind: "workforce_manager" }] },
  { approvers: [{ kind: "hr_manager" }] },
];
const byHrTeamAlone = [{ approvers: [{ kind: "hr_team" }] }];

describe("GET /home's worker: who a request waits for", () => {
  it("names the kinds its current step names, and none of what's Approved", async () => {
    const acme = await anAccount();
    await setApprovalWorkflow(owner, acme.id, byManagerThenHr);
    const worker = await aWorkerOn(acme);
    const first = await leave(worker, annual.id, "2026-07-06", "2026-07-06");
    await leave(worker, annual.id, "2026-07-07", "2026-07-07");
    await fixtures.approved(worker, first, today);
    await setApprovalWorkflow(owner, acme.id, null);
    await leave(worker, annual.id, "2026-07-08", "2026-07-08", {
      approve: true,
    });

    const { items } = (await summaryOf(worker)).comingUp as {
      items: { state: string; waitsFor?: string[] }[];
    };
    expect(items.map(({ state, waitsFor }) => [state, waitsFor])).toEqual([
      ["requested", ["hr_manager"]],
      ["requested", ["workforce_manager"]],
      ["approved", undefined],
    ]);
  });
});

describe("GET /home's manager: only what they could decide now", () => {
  it("leaves out a request that waits for others, and one whose earlier step they passed", async () => {
    const acme = await anAccount();
    await setApprovalWorkflow(owner, acme.id, byManagerThenHr);
    const ada = await aWorkerOn(acme);
    const later = await leave(ada, annual.id, "2026-07-06", "2026-07-06");
    const now = await leave(ada, annual.id, "2026-07-07", "2026-07-07");
    await fixtures.approved(ada, later, today);

    const { manager } = await managerHome(managing([acme], [ada]));
    expect(manager!.attention.requestedLeave).toBe(1);
    expect(manager!.leaveToDecide).toMatchObject({
      items: [{ id: now }],
      hasMore: false,
    });

    // Alice, the User here, passed the other's first step.
    const grants = managing([acme], [ada]);
    const worker = `worker:${ada.id}` as const;
    const both: Grants = {
      ...grants,
      [worker]: [...grants[worker]!, "can_approve_as_hr_manager"],
    };
    expect(
      (await managerHome(both)).manager!.leaveToDecide.items.map(
        ({ id }) => id,
      ),
    ).toEqual([now]);
  });

  it("counts none for an Administrator, whose override isn't a decision that waits for them", async () => {
    const acme = await anAccount();
    const ada = await aWorkerOn(acme);
    await leave(ada, annual.id, "2026-07-06", "2026-07-06");

    const { manager } = await managerHome({
      "platform:poc": ["administrator"],
    });

    expect(manager!.attention.requestedLeave).toBe(0);
    expect(manager!.leaveToDecide).toEqual({ items: [], hasMore: false });
  });
});

describe("GET /home's manager: Leave to decide", () => {
  it("gives the 5 that start soonest, whoever's they are, and says there are more", async () => {
    const acme = await anAccount();
    const ada = await aWorkerOn(acme);
    const ben = await aWorkerOn(acme);
    const grants = managing([acme], [ada, ben]);
    const hours = await leave(ben, flexi.id, "2026-07-01", "2026-07-02");
    await leave(ada, annual.id, "2026-07-10", "2026-07-10");
    await leave(ada, annual.id, "2026-07-03", "2026-07-06");
    await leave(ben, annual.id, "2026-07-08", "2026-07-08");
    await leave(ada, annual.id, "2026-07-14", "2026-07-14");
    // Decided already, and nothing to decide.
    await leave(ada, annual.id, "2026-06-24", "2026-06-24", { approve: true });
    await offSick(ben, "2026-06-12");

    const five = (await managerHome(grants)).manager!;
    expect(five.leaveToDecide).toMatchObject({
      items: [
        { workerId: ben.id, firstDay: "2026-07-01" },
        { workerId: ada.id, firstDay: "2026-07-03" },
        { workerId: ben.id, firstDay: "2026-07-08" },
        { workerId: ada.id, firstDay: "2026-07-10" },
        { workerId: ada.id, firstDay: "2026-07-14" },
      ],
      hasMore: false,
    });
    expect(five.leaveToDecide.items[0]).toEqual({
      id: hours,
      workerId: ben.id,
      workerName: ben.name,
      account: acme,
      typeName: "Flexi leave",
      firstDay: "2026-07-01",
      lastDay: "2026-07-02",
      startsAfternoon: false,
      endsMorning: false,
      // 2 days of 8h, in minutes.
      unit: "hours",
      amount: 960,
      warnings: [],
    });
    expect(five.leaveToDecide.items[1]).toMatchObject({
      unit: "days",
      amount: 2,
    });

    await leave(ben, annual.id, "2026-06-29", "2026-06-29");
    const six = (await managerHome(grants)).manager!;
    expect(six.attention.requestedLeave).toBe(6);
    expect(six.leaveToDecide.items).toHaveLength(5);
    expect(six.leaveToDecide.items[0]).toMatchObject({
      firstDay: "2026-06-29",
    });
    expect(six.leaveToDecide.hasMore).toBe(true);
  });

  it("warns of a broken Limit and of a deficit, each on the request that makes it", async () => {
    const acme = await anAccount();
    const long = await aWorkerOn(acme, "FJ");
    const over = await aWorkerOn(acme);
    const both = await aWorkerOn(acme, "FJ");
    const rolling = await aWorkerOn(acme);
    // 25 days a year: 26 asked for, and over a week at once. Elsewhere, 5
    // days of Carer's leave in any 12 months.
    await leave(long, annual.id, "2026-07-06", "2026-07-13");
    await leave(long, annual.id, "2026-08-03", "2026-08-04");
    await leave(over, annual.id, "2026-07-07", "2026-08-11");
    await leave(both, annual.id, "2026-07-08", "2026-08-12");
    await leave(rolling, caring.id, "2026-07-09", "2026-07-16");

    const { manager } = await managerHome(
      managing([acme], [long, over, both, rolling]),
    );

    expect(
      manager!.leaveToDecide.items.map(({ workerId, warnings }) => ({
        workerId,
        warnings,
      })),
    ).toEqual([
      { workerId: long.id, warnings: ["limit"] },
      { workerId: over.id, warnings: ["deficit"] },
      { workerId: both.id, warnings: ["limit", "deficit"] },
      { workerId: rolling.id, warnings: ["deficit"] },
      { workerId: long.id, warnings: [] },
    ]);
  });

  it("warns of a deficit in a closed Leave year its Carry-over's Paused by list cut", async () => {
    const acme = await anAccount();
    const worker = await aWorkerOn(acme);
    // Off sick all June 2025, which paused Annual leave when 2025 closed:
    // 25 days less 2.08, up to 23. The Policy pauses nothing today.
    await leave(worker, sickness.id, "2025-06-01", "2025-06-30");
    const id = newId();
    await fixtures.db
      .insertInto("carryOvers")
      .values({
        id,
        workerId: worker.id,
        typeId: annual.id,
        yearFirstDay: "2025-01-01",
        yearLastDay: "2025-12-31",
        anchor: "2026-01-01",
        deficitCarries: false,
        allowance: 25,
        pausedBy: [sickness.id],
        leftOver: 23,
        deficit: 0,
      })
      .execute();
    await fixtures.db
      .insertInto("carryOverTierParts")
      .values({
        carryOverId: id,
        tier: 1,
        cap: "5",
        expiryMonths: 6,
        useBy: "2026-06-30",
        days: "5",
      })
      .execute();
    // 24 days asked for.
    await leave(worker, annual.id, "2025-11-03", "2025-12-04");

    const { manager } = await managerHome(managing([acme], [worker]));

    expect(manager!.leaveToDecide.items).toMatchObject([
      { workerId: worker.id, amount: 24, warnings: ["deficit"] },
    ]);
  });
});

describe("GET /home's manager: Who's off", () => {
  it("gives who is off today, and then over the next 14 days, what's confirmed alone", async () => {
    const acme = await anAccount();
    const ada = await aWorkerOn(acme);
    const ben = await aWorkerOn(acme);
    const cat = await aWorkerOn(acme);
    const sick = await offSick(ben, "2026-06-12");
    const away = await leave(ada, annual.id, "2026-06-11", "2026-06-16", {
      approve: true,
    });
    const last = await leave(ada, annual.id, "2026-06-29", "2026-07-03", {
      approve: true,
    });
    const next = await leave(cat, annual.id, "2026-06-18", "2026-06-18", {
      approve: true,
    });
    // Past the 14th day, Monday 29 June, and not confirmed.
    await leave(cat, annual.id, "2026-06-30", "2026-06-30", { approve: true });
    await leave(cat, annual.id, "2026-06-15", "2026-06-16");
    await leave(cat, annual.id, "2026-06-22", "2026-06-22");

    const { manager } = await managerHome(managing([acme], [ada, ben, cat]));

    const whole = { startsAfternoon: false, endsMorning: false };
    expect(manager!.whosOff).toEqual({
      today: [
        {
          id: away,
          workerId: ada.id,
          workerName: ada.name,
          account: acme,
          typeName: "Annual leave",
          firstDay: "2026-06-11",
          lastDay: "2026-06-16",
          ...whole,
        },
        {
          id: sick,
          workerId: ben.id,
          workerName: ben.name,
          account: acme,
          typeName: "Sickness",
          firstDay: "2026-06-12",
          lastDay: null,
          ...whole,
        },
      ],
      upcoming: {
        items: [
          expect.objectContaining({ id: next, workerId: cat.id }),
          expect.objectContaining({ id: last, workerId: ada.id }),
        ],
        hasMore: false,
      },
    });
  });

  it("has what's under way over a weekend among what's next", async () => {
    const acme = await anAccount();
    const ada = await aWorkerOn(acme);
    const id = await leave(ada, annual.id, "2026-06-19", "2026-06-22", {
      approve: true,
    });

    // Saturday.
    expect(
      (await managerHome(managing([acme], [ada]), { on: "2026-06-20" }))
        .manager!.whosOff,
    ).toMatchObject({ today: [], upcoming: { items: [{ id }] } });
  });

  it("holds the first 5 to come, and says there are more", async () => {
    const acme = await anAccount();
    const ada = await aWorkerOn(acme);
    const grants = managing([acme], [ada]);
    const days = ["17", "19", "22", "24", "26"].map((day) => `2026-06-${day}`);
    for (const day of days) {
      await leave(ada, annual.id, day, day, { approve: true });
    }

    expect((await managerHome(grants)).manager!.whosOff.upcoming.hasMore).toBe(
      false,
    );
    await leave(ada, annual.id, "2026-06-29", "2026-06-29", { approve: true });
    expect((await managerHome(grants)).manager!.whosOff.upcoming).toEqual({
      items: days.map((firstDay) => expect.objectContaining({ firstDay })),
      hasMore: true,
    });
  });
});

/** What FGA grants a member of HR teams that cover `workers`. */
const covering = (...workers: Worker[]): Grants =>
  Object.fromEntries(
    workers.map(({ id }) => [
      `worker:${id}`,
      [
        "can_view",
        "can_manage_time",
        "covered_by_hr",
        "can_approve_as_hr_team",
      ],
    ]),
  );

/** `GET /home`'s parts for a Home that asks for `covered` too. */
async function coveredHome(
  grants: Grants,
  { own, on = today }: { own?: Worker; on?: string } = {},
) {
  const { status, body } = await homeFor(own, on, {
    grants,
    query: "?covered",
  });
  expect(status).toBe(200);
  return body as { worker?: unknown; manager?: Managed; covered?: Covered };
}

describe("GET /home's covered: who has one", () => {
  it("is there only when Home asks for it, and there's a Worker in use their teams cover", async () => {
    const ada = await fixtures.aWorker();
    const gone = await fixtures.aWorker();
    await fixtures.archived(gone);

    expect(await coveredHome(covering(ada))).toEqual({
      covered: nothingCovered,
    });
    expect(await managerHome(covering(ada))).toEqual({});
    expect(await coveredHome(covering(gone))).toEqual({});
    expect(await coveredHome({})).toEqual({});
  });
});

describe("GET /home's covered: what it holds", () => {
  it("has everyone covered in Who's off, today and the next 14 days, saying their Account and Country", async () => {
    const acme = await anAccount();
    const ada = await aWorkerOn(acme, "FJ");
    const ben = await fixtures.aWorker();
    const other = await fixtures.aWorker();
    for (const worker of [ada, ben, other]) {
      await offSick(worker, "2026-06-12");
    }
    await leave(ben, annual.id, "2026-06-29", "2026-06-29", { approve: true });
    await leave(ben, annual.id, "2026-06-30", "2026-06-30", { approve: true });

    const { covered } = await coveredHome(covering(ada, ben));

    expect(covered!.whosOff.today).toEqual([
      expect.objectContaining({
        workerId: ada.id,
        account: acme,
        country: "FJ",
      }),
      expect.objectContaining({
        workerId: ben.id,
        account: null,
        country: "TO",
      }),
    ]);
    expect(covered!.whosOff.upcoming).toEqual({
      items: [expect.objectContaining({ firstDay: "2026-06-29" })],
      hasMore: false,
    });
  });

  it("calls for attention for the Unallocated alone, never the User's own Worker", async () => {
    const acme = await anAccount();
    const allocated = await aWorkerOn(acme, "MV");
    const ben = await fixtures.aWorker();
    const own = await fixtures.aWorker();
    await moved(ben, "MV");
    await moved(own, "MV");
    for (const worker of [allocated, ben, own]) {
      await leave(worker, annual.id, "2026-07-06", "2026-07-07");
      await offSick(worker, "2026-06-12");
    }

    const { covered } = await coveredHome(covering(allocated, ben, own), {
      own,
    });

    expect(workersOf(covered!.leaveToDecide.items)).toEqual([ben.id]);
    expect(covered!.leaveToDecide.items[0]).toMatchObject({
      account: null,
      country: "MV",
      unit: "days",
      amount: 2,
    });
    expect(covered!.attention).toMatchObject({
      requestedLeave: 1,
      openAbsences: { count: 1, workerId: ben.id },
    });
    expect(workersOf(covered!.whosOff.today).sort()).toEqual(
      [allocated.id, ben.id, own.id].sort(),
    );
  });

  it("counts a request on an Account only where its step names the HR team alone", async () => {
    const acme = await anAccount();
    const hrAlone = await anAccount();
    await setApprovalWorkflow(owner, hrAlone.id, byHrTeamAlone);
    const ada = await aWorkerOn(acme);
    const ben = await aWorkerOn(hrAlone);
    const cal = await fixtures.aWorker();
    for (const worker of [ada, ben, cal]) {
      await leave(worker, annual.id, "2026-07-06", "2026-07-06");
    }

    const { covered } = await coveredHome(covering(ada, ben, cal));

    expect(covered!.attention.requestedLeave).toBe(2);
    expect(covered!.leaveToDecide.items).toEqual([
      expect.objectContaining({ workerId: ben.id, account: hrAlone }),
      expect.objectContaining({ workerId: cal.id, account: null }),
    ]);
  });

  it("counts Missing days and unbooked Requirements of the Unallocated alone", async () => {
    const acme = await anAccount();
    const keeper = await fixtures.aWorker();
    await moved(keeper, "MV");
    const owing = await fixtures.aWorker();
    await moved(owing, "PT");
    const grants = covering(
      keeper,
      owing,
      await aWorkerOn(acme, "MV"),
      await aWorkerOn(acme, "PT"),
    );

    expect(
      (await coveredHome(grants, { on: "2026-07-20" })).covered!.attention,
    ).toEqual({ ...nothingToDo.attention, missingTimesheetDays: 20 });
    expect(
      (await coveredHome(grants, { on: "2026-08-20" })).covered!.attention,
    ).toMatchObject({ unbookedRequirements: 1 });
  });

  it("counts no Worker twice for someone who manages an Account too", async () => {
    const acme = await anAccount();
    const ada = await aWorkerOn(acme);
    const ben = await fixtures.aWorker();
    for (const worker of [ada, ben]) {
      await leave(worker, annual.id, "2026-07-06", "2026-07-07");
    }
    const both = {
      ...covering(ada, ben),
      [`account:${acme.id}`]: ["can_view", "can_view_workers"],
    } as Grants;

    const { manager, covered } = await coveredHome(both);

    expect(workersOf(manager!.leaveToDecide.items)).toEqual([ada.id]);
    expect(workersOf(covered!.leaveToDecide.items)).toEqual([ben.id]);
  });
});
