import { testDb } from "@poc/db/testing";
import type {
  Event,
  AccountEvent,
  AccountRecord,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";
import { memoryNudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createDashboardData } from "./dashboard.server.ts";
import { receive as receiveNudging } from "./receive.server.ts";

const db = await testDb<DB>();

/** `receive`, for these tests, which look only at the figures. */
const receive = (db: Kysely<DB>, event: Event) =>
  receiveNudging(db, event, memoryNudger());

const author = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createDashboardData(db, author);

const by = { id: author.id, name: author.name, email: author.email };

/** An Event for a Worker, whole as Worker sends it. */
function workerEvent(worker: Partial<WorkerRecord>): WorkerEvent {
  return {
    source: "poc.worker",
    detailType: "Worker changed",
    detail: {
      id: "01KH0000000000000000000EW1",
      by,
      worker: {
        id: "01KH00000000000000000000W1",
        name: "Mia Novak",
        role: "Painter",
        location: "York",
        status: "Active",
        email: "mia.novak@example.com",
        country: "GB",
        startDate: "2026-02-02",
        accountId: null,
        archived: false,
        version: 1,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
        ...worker,
      },
    },
  };
}

/** An Event for an Account, whole as Account sends it. */
function accountEvent(account: Partial<AccountRecord>): AccountEvent {
  return {
    source: "poc.account",
    detailType: "Account changed",
    detail: {
      id: "01KH0000000000000000000EA1",
      by,
      account: {
        id: "01KH00000000000000000000A1",
        name: "Acme Construction",
        ownerEmail: "priyashah@recipher.co.uk",
        country: "GB",
        plan: "Team",
        status: "Active",
        customerSince: "2021-03-14",
        seats: 3,
        archived: false,
        version: 1,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
        ...account,
      },
    },
  };
}

const figure = async (label: string) =>
  (await data.getDashboard()).stats.find((stat) => stat.label === label);

describe("Home's dashboard", () => {
  it("counts the seeded Workers and Accounts first, then the seeded figures", async () => {
    const { stats } = await data.getDashboard();

    expect(stats).toEqual([
      { label: "Active workers", value: "36", detail: "of 48 Workers" },
      { label: "Open accounts", value: "7", detail: "of 8 Accounts" },
      { label: "Jobs this week", value: "317", detail: "+12% on last week" },
      { label: "Revenue", value: "£48,250", detail: "+8% on last week" },
    ]);
  });

  it("no longer returns activity", async () => {
    expect(await data.getDashboard()).not.toHaveProperty("activity");
  });

  it("charts the week from Mon to Sun", async () => {
    const { week } = await data.getDashboard();

    expect(week).toEqual([
      { day: "Mon", jobs: 58 },
      { day: "Tue", jobs: 64 },
      { day: "Wed", jobs: 71 },
      { day: "Thu", jobs: 49 },
      { day: "Fri", jobs: 53 },
      { day: "Sat", jobs: 17 },
      { day: "Sun", jobs: 5 },
    ]);
  });
});

describe("Active workers, after Worker's Events", () => {
  it("counts an added Active Worker", async () => {
    await receive(db, workerEvent({ status: "Active", version: 1 }));

    expect(await figure("Active workers")).toMatchObject({
      value: "37",
      detail: "of 49 Workers",
    });
  });

  it("counts a Worker no longer Active out of the figure, but not out of N", async () => {
    await receive(db, workerEvent({ status: "On leave", version: 2 }));

    expect(await figure("Active workers")).toMatchObject({
      value: "36",
      detail: "of 49 Workers",
    });
  });

  it("leaves an Archived Worker out of both, even an Active one", async () => {
    await receive(
      db,
      workerEvent({
        id: "01KE5Q8600QHD3G5NVDNREMKPT",
        status: "Active",
        archived: true,
        version: 2,
      }),
    );

    expect(await figure("Active workers")).toMatchObject({
      value: "35",
      detail: "of 48 Workers",
    });
  });
});

describe("Open accounts, after Account's Events", () => {
  it("counts an added Trial Account", async () => {
    await receive(db, accountEvent({ status: "Trial", version: 1 }));

    expect(await figure("Open accounts")).toMatchObject({
      value: "8",
      detail: "of 9 Accounts",
    });
  });

  it("counts a Churned Account out of the figure, but not out of N", async () => {
    await receive(db, accountEvent({ status: "Churned", version: 2 }));

    expect(await figure("Open accounts")).toMatchObject({
      value: "7",
      detail: "of 9 Accounts",
    });
  });

  it("leaves an Archived Account out of both", async () => {
    await receive(
      db,
      accountEvent({
        id: "01KHHVYC00NXFW6B26SM9D5VRJ",
        status: "Trial",
        archived: true,
        version: 2,
      }),
    );
    await receive(
      db,
      accountEvent({
        id: "01KJ91GV009EH32Y3ZDAE4GTMA",
        status: "Churned",
        archived: true,
        version: 2,
      }),
    );

    expect(await figure("Open accounts")).toMatchObject({
      value: "6",
      detail: "of 7 Accounts",
    });
  });
});
