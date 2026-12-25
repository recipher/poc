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
};
const data = createDashboardData(db);
const today = "2027-03-10";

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

const pulse = () => data.getAdministratorPulse(today);

describe("Home's figures", () => {
  it("counts the seeded Workers, Accounts, Legal Entities and Pay groups, leaving Archived ones out", async () => {
    expect(await pulse()).toMatchObject({
      workers: { active: 56, total: 68 },
      accounts: { open: 7, total: 8 },
      legalEntities: 12,
      payGroups: 15,
    });
  });
});

describe("Active workers, after Worker's Events", () => {
  it("counts an added Active Worker", async () => {
    await receive(db, workerEvent({ status: "Active", version: 1 }));

    expect((await pulse()).workers).toEqual({ active: 57, total: 69 });
  });

  it("counts a Worker no longer Active out of the figure, but not out of N", async () => {
    await receive(db, workerEvent({ status: "On leave", version: 2 }));

    expect((await pulse()).workers).toEqual({ active: 56, total: 69 });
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

    expect((await pulse()).workers).toEqual({ active: 55, total: 68 });
  });
});

describe("Open accounts, after Account's Events", () => {
  it("counts an added Trial Account", async () => {
    await receive(db, accountEvent({ status: "Trial", version: 1 }));

    expect((await pulse()).accounts).toEqual({ open: 8, total: 9 });
  });

  it("counts a Churned Account out of the figure, but not out of N", async () => {
    await receive(db, accountEvent({ status: "Churned", version: 2 }));

    expect((await pulse()).accounts).toEqual({ open: 7, total: 9 });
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

    expect((await pulse()).accounts).toEqual({ open: 6, total: 7 });
  });
});
