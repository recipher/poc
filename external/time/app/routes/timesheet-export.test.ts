// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import type { Timesheet } from "../lib/policies";
import { contextOf, type RenderOptions } from "../test/render";
import { loader } from "./timesheet-export";

// The Timesheet export's download: a CSV of one Worker's record over the
// dates asked, for anyone who may see that Timesheet and nobody else.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const inigo = inCountry("ES");
const leaver = inCountry("JP");
const switchedOff = inCountry("UY");
const nobody = inCountry("BO");

const userOf = (worker: { name: string; email: string }) => ({
  id: `auth0|${worker.email}`,
  name: worker.name,
  email: worker.email,
});

/** The Worker themself, as My timesheet's User. */
const ownerOf = (worker: (typeof seededWorkers)[number]): RenderOptions => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  timesheet: createTimesheetData(db, userOf(worker), memoryPublisher()),
});

/** tom, an Approver of the Workers with `ids`. */
const approverOf = (...ids: string[]): RenderOptions => ({
  email: "tom@example.com",
  grants: Object.fromEntries(
    ids.map((id) => [
      `worker:${id}`,
      ["can_view", "can_manage_time", "can_decide_time"],
    ]),
  ),
  timesheet: createTimesheetData(
    db,
    { id: "auth0|tom", name: "Tom", email: "tom@example.com" },
    memoryPublisher(),
  ),
});

async function setTimesheet(country: Country, timesheet: Timesheet) {
  const added = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error(`${country} was refused`);
  const set = await policies.setTimesheet(added.value.id, timesheet);
  if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
}

async function record(worker: (typeof seededWorkers)[number], date: string) {
  const saved = await createTimesheetData(
    db,
    userOf(worker),
    memoryPublisher(),
  ).saveDay(
    {
      workerId: worker.id,
      date,
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      version: 0,
    },
    new Date("2026-06-15T10:00:00Z"),
  );
  if (!saved.ok) throw new Error(`${date} was refused: ${saved.failure}`);
}

beforeAll(async () => {
  await setTimesheet("ES", { state: "required", from: "2026-06-01" });
  await setTimesheet("JP", { state: "required", from: "2026-06-01" });
  await setTimesheet("UY", { state: "optional" });
  await record(inigo, "2026-06-01");
  await record(leaver, "2026-06-01");
  await record(switchedOff, "2026-06-02");
  await policies
    .policyAt({ country: "UY", region: null, accountId: null })
    .then((policy) => policies.setTimesheet(policy!.id, { state: "off" }));
  // The leaver left on Wednesday 3 June and is Archived.
  await owner
    .updateTable("workerCopies")
    .set({ leavingDate: "2026-06-03", archived: true })
    .where("id", "=", leaver.id)
    .execute();
});

/** The export of `query`, as `options`' User. */
const download = (query: string, options: RenderOptions) =>
  loader({
    request: new Request(`http://time.test/timesheet-export?${query}`),
    params: {},
    context: contextOf(data, options),
  } as unknown as Parameters<typeof loader>[0]);

/** Whatever the loader throws, or returns. */
const outcome = (query: string, options: RenderOptions) =>
  download(query, options).catch((thrown: unknown) => thrown);

/** The status of a refusal thrown as `data(null, { status })`. */
const statusOf = (thrown: unknown) =>
  (thrown as { init?: { status?: number } }).init?.status ??
  (thrown as Response).status;

/** The CSV's lines, past its header (reading the text drops the byte-order mark). */
const linesOf = async (response: Response) =>
  (await response.text()).split("\r\n").slice(1, -1);

describe("the Timesheet export", () => {
  it("downloads the User's own Timesheet as a CSV", async () => {
    const response = await download(
      `worker=${inigo.id}&from=2026-06-01&to=2026-06-05`,
      ownerOf(inigo),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="timesheet-inigo-fernandez-2026-06-01-to-2026-06-05.csv"',
    );
    // A UTF-8 byte-order mark, then the header.
    const bytes = new Uint8Array(await response.clone().arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await response.clone().text()).toMatch(/^Worker,Worker reference,/);
    expect(
      (await linesOf(response)).map((line) => line.split(",").slice(3, 11)),
    ).toEqual([
      ["2026-06-01", "09:00", "17:00", "No", "480", "480", "480", "Recorded"],
      ["2026-06-02", "", "", "", "", "", "480", "Missing"],
      ["2026-06-03", "", "", "", "", "", "480", "Missing"],
      ["2026-06-04", "", "", "", "", "", "480", "Missing"],
      ["2026-06-05", "", "", "", "", "", "480", "Missing"],
    ]);
  });

  it("downloads a Timesheet turned Off with days recorded, still the Worker's to see", async () => {
    const response = await download(
      `worker=${switchedOff.id}&from=2026-06-01&to=2026-06-05`,
      ownerOf(switchedOff),
    );
    expect((await linesOf(response)).map((line) => line.split(",")[3])).toEqual(
      ["2026-06-02"],
    );
  });

  it("downloads an Archived leaver's for an Approver, leaving out the days after they left", async () => {
    const response = await download(
      `worker=${leaver.id}&from=2026-05-25&to=2026-06-12`,
      approverOf(leaver.id),
    );
    expect(
      (await linesOf(response)).map((line) => line.split(",").slice(3, 4)[0]),
    ).toEqual(["2026-06-01", "2026-06-02", "2026-06-03"]);
  });

  it("downloads any Worker's for an Administrator", async () => {
    const response = await download(
      `worker=${inigo.id}&from=2026-06-01&to=2026-06-01`,
      { timesheet: approverOf().timesheet },
    );
    expect(await linesOf(response)).toHaveLength(1);
  });

  it("caps To at today", async () => {
    const response = await download(
      `worker=${inigo.id}&from=2026-06-12&to=2026-06-30`,
      ownerOf(inigo),
    );
    expect(response.headers.get("Content-Disposition")).toContain(
      "2026-06-12-to-2026-06-15.csv",
    );
  });

  it("is Not found for a User who may not see the Timesheet", async () => {
    // Another Worker, managed by nobody asking.
    expect(
      statusOf(
        await outcome(
          `worker=${inigo.id}&from=2026-06-01&to=2026-06-05`,
          ownerOf(switchedOff),
        ),
      ),
    ).toBe(404);
    // An Approver of someone else.
    expect(
      statusOf(
        await outcome(
          `worker=${inigo.id}&from=2026-06-01&to=2026-06-05`,
          approverOf(leaver.id),
        ),
      ),
    ).toBe(404);
    // Their own, Off with nothing recorded.
    expect(
      statusOf(
        await outcome(
          `worker=${nobody.id}&from=2026-06-01&to=2026-06-05`,
          ownerOf(nobody),
        ),
      ),
    ).toBe(404);
    // A Worker Time doesn't hold.
    expect(
      statusOf(
        await outcome(
          "worker=01JZ0000000000000000000000&from=2026-06-01&to=2026-06-05",
          { timesheet: approverOf().timesheet },
        ),
      ),
    ).toBe(404);
  });

  it("is a Bad request for dates that aren't, or From after To", async () => {
    for (const query of [
      `worker=${inigo.id}`,
      `worker=${inigo.id}&from=2026-06-05&to=2026-06-01`,
      `worker=${inigo.id}&from=1 June&to=2026-06-05`,
      `worker=${inigo.id}&from=2026-06-16&to=2026-06-30`,
    ]) {
      expect(statusOf(await outcome(query, ownerOf(inigo)))).toBe(400);
    }
  });
});

describe("an Account's Timesheet export", () => {
  const brightside = leaver.accountId!;
  const granite = switchedOff.accountId!;

  it("downloads each of the Account's Workers with rows, Archived leavers included", async () => {
    const response = await download(
      `account=${brightside}&from=2026-05-25&to=2026-06-12`,
      { timesheet: approverOf().timesheet },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="timesheet-brightside-homes-2026-05-25-to-2026-06-12.csv"',
    );
    expect(await response.clone().text()).toMatch(/^Worker,Worker reference,/);
    // The leaver's, to his Leaving date; his Account's others have none.
    expect(
      (await linesOf(response)).map((line) => line.split(",").slice(0, 4)),
    ).toEqual([
      [leaver.name, leaver.id, "Brightside Homes", "2026-06-01"],
      [leaver.name, leaver.id, "Brightside Homes", "2026-06-02"],
      [leaver.name, leaver.id, "Brightside Homes", "2026-06-03"],
    ]);
  });

  it("includes a Worker whose Timesheet is now Off, with days recorded in range", async () => {
    const response = await download(
      `account=${granite}&from=2026-06-01&to=2026-06-05`,
      { timesheet: approverOf().timesheet },
    );
    expect(
      (await linesOf(response)).map((line) => line.split(",").slice(0, 4)),
    ).toEqual([
      [switchedOff.name, switchedOff.id, "Granite & Co", "2026-06-02"],
    ]);
  });

  it("downloads an Approver's, of the Workers they manage", async () => {
    const response = await download(
      `account=${brightside}&from=2026-05-25&to=2026-06-12`,
      approverOf(leaver.id),
    );
    expect(await linesOf(response)).toHaveLength(3);
  });

  it("is Not found for a User who manages none of its Workers, or has no Team", async () => {
    // An Approver of another Account's Worker.
    expect(
      statusOf(
        await outcome(
          `account=${brightside}&from=2026-06-01&to=2026-06-05`,
          approverOf(inigo.id),
        ),
      ),
    ).toBe(404);
    // A Worker, even of that Account.
    expect(
      statusOf(
        await outcome(
          `account=${brightside}&from=2026-06-01&to=2026-06-05`,
          ownerOf(leaver),
        ),
      ),
    ).toBe(404);
    // An Account Time doesn't hold.
    expect(
      statusOf(
        await outcome(
          "account=01JZ0000000000000000000000&from=2026-06-01&to=2026-06-05",
          { timesheet: approverOf().timesheet },
        ),
      ),
    ).toBe(404);
  });

  it("is a Bad request for dates that aren't", async () => {
    expect(
      statusOf(
        await outcome(`account=${brightside}&from=2026-06-05&to=2026-06-01`, {
          timesheet: approverOf().timesheet,
        }),
      ),
    ).toBe(400);
  });
});
