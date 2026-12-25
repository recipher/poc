// @vitest-environment node
import type { CheckedCredential } from "@poc/auth/react-router.server";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fakeAsker, type Grants } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { alice } from "@poc/tools/testing";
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
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { loader as rootLoader, middleware } from "../root";
import {
  ownerGrants,
  toolFixtures,
  type Worker,
} from "../test/tool-fixtures.ts";
import { loader } from "./home-summary";
import { loader as toolsLoader } from "./tools";

// `GET /home` (ADR 0107), run as the built server runs it: behind the
// root's middleware, for the credential Home signs and nothing else.

/** The credential Home could have signed, and the Shell, here. */
const homes = "home's";
const shells = "the shell's";

/** Whom Home's credential names, what FGA grants them, and whether it answers. */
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
  timeAsker: () =>
    fakeAsker(caller.grants, { unavailable: caller.unavailable }),
}));
vi.mock("../lib/publisher.server", async () => {
  const { memoryPublisher } = await import("@poc/events/server");
  return { publisher: memoryPublisher() };
});

/** Time's server: its root over `/home`, a Tool endpoint and every other page. */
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

/** A request to Time's server. */
async function ask(path: string, headers: Record<string, string> = {}) {
  const response = await server(
    new Request(`https://time.test${path}`, { headers }),
  );
  return { status: response.status, text: await response.text() };
}

/** `GET /home` on `today`, with Home's credential for the User who owns `worker`'s Worker, if any. */
async function homeFor(worker: Worker | undefined, today: string) {
  vi.stubEnv("TIME_TODAY", today);
  caller.user = worker
    ? { id: `auth0|${worker.id}`, name: worker.name, email: worker.email }
    : alice;
  caller.grants = worker ? ownerGrants(worker) : {};
  const { status, text } = await ask("/home", { [credentialHeader]: homes });
  return { status, body: JSON.parse(text) as unknown };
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
type CaseCountry = "PT" | "LA" | "BT" | "MV" | "SV";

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
  const added = await policies.addPolicy(country, null);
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
  await policies.setPolicyType(portugal, annual.id, {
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
  });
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

/** `worker`'s Leave of the Type with `typeId`, Approved when `approve`. */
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

/** Reports `worker` off sick from `firstDay`, with no end date yet. */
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
          firstDay: "2026-07-06",
          lastDay: "2026-07-07",
          ...whole,
        },
        {
          kind: "timeOff",
          id: last,
          typeName: "Carer's leave",
          state: "requested",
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
        state: "required",
        week: { firstDay: "2026-06-15", lastDay: "2026-06-21" },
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
        state: "optional",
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
