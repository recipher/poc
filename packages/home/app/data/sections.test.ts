import { accounts as seededAccounts } from "@poc/account/seed";
import { FgaUnavailable } from "@poc/fga";
import type { Grants } from "@poc/fga/testing";
import { workers } from "@poc/worker/seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { archivedAccount, archivedWorker } from "../../db/seeded-local-copies";
import {
  accountTeamMemberOf,
  allOf,
  hrTeamMemberOf,
  hrManagerOf,
  ownerOf,
  payrollManagerOf,
  plainMemberOf,
  type TestFga,
  testFga,
  workerIs,
  workforceManagerOf,
} from "../test/fga";
import { activeAccounts, seededOn } from "../test/seeded";
import { createDashboardData } from "./dashboard.server";
import { askHats } from "./sections.server";

const today = "2027-06-10";
let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${today}T12:00:00Z`), toFake: ["Date"] });
  db = await seededOn(today);
});
afterEach(() => {
  vi.useRealTimers();
});

const email = "lucy@example.com";

const account = (name: string) => {
  const { id } = seededAccounts.find((each) => each.name === name)!;
  return { id, name };
};
const acme = account("Acme Construction");
const brightside = account("Brightside Homes");
const granite = account("Granite & Co");
const ivyCourt = { id: archivedAccount.id, name: archivedAccount.name };
const sanne = workers.find(({ name }) => name === "Sanne Visser")!.id;

async function sectionsOf(fga: TestFga | Grants, accountId?: string) {
  const { asker } = isFga(fga) ? fga : testFga(email, fga);
  const request = asker();
  return createDashboardData(db).getSections(
    request,
    await askHats(request),
    accountId ?? null,
  );
}
const isFga = (fga: TestFga | Grants): fga is TestFga => "calls" in fga;

describe("asking FGA what a User wears", () => {
  const batchCheck =
    "batchCheck platform:poc#administrator, app:account#member, app:worker#workforce_manager, app:worker#hr_manager, app:entities#payroll_manager, app:account#account_member, app:files#can_view, app:worker#hr_team_member, app:account#account_team_member";

  it.each([
    [
      "an Account Owner",
      ownerOf(acme.id),
      [
        "list can_view account",
        "list can_view_legal_entities account",
        "list can_view_workers account",
      ],
    ],
    [
      "a Workforce manager",
      workforceManagerOf(acme.id),
      ["list can_view account", "list can_view_workers account"],
    ],
    [
      "an HR manager",
      hrManagerOf(acme.id),
      ["list can_view account", "list can_view_workers account"],
    ],
    [
      "a Payroll manager",
      payrollManagerOf(acme.id),
      ["list can_view account", "list can_view_legal_entities account"],
    ],
    [
      "an Account member with neither role",
      plainMemberOf(acme.id),
      ["list can_view account"],
    ],
    [
      "an Account team member",
      accountTeamMemberOf(acme.id),
      ["list can_view account", "list can_view_legal_entities account"],
    ],
    ["an HR team member", hrTeamMemberOf(sanne), ["list covered_by_hr worker"]],
    ["a Worker", workerIs(sanne), []],
    ["a User with nothing", {}, []],
  ])(
    "is one BatchCheck, then only the lists that matter to %s, with whether they're a Worker",
    async (_, grants, lists) => {
      const fga = testFga(email, grants);

      await sectionsOf(fga);

      expect(fga.calls[0]).toBe(batchCheck);
      expect(fga.calls.slice(1).sort()).toEqual([
        ...lists,
        "list owner worker",
      ]);
    },
  );

  it("asks no list again for 5 minutes, then does", async () => {
    const fga = testFga(email, ownerOf(acme.id));
    await sectionsOf(fga);
    fga.calls.length = 0;

    vi.setSystemTime(new Date(`${today}T12:04:59Z`));
    await sectionsOf(fga);
    expect(fga.calls).toEqual([batchCheck]);

    vi.setSystemTime(new Date(`${today}T12:05:01Z`));
    await sectionsOf(fga);
    expect(fga.calls).toHaveLength(6);
  });
});

describe("the Accounts section", () => {
  it("is none for a User with no Accounts", async () => {
    expect((await sectionsOf(workerIs(sanne))).accounts).toBeNull();
  });

  it("holds every Account not Archived, by name, across all of them at first", async () => {
    expect(
      (await sectionsOf(ownerOf(granite.id, ivyCourt.id, acme.id))).accounts,
    ).toEqual({
      active: [acme, granite],
      archived: [ivyCourt],
      scoped: null,
      managesWorkers: true,
      hats: {
        workforce: [acme.id, granite.id],
        payroll: [acme.id, granite.id],
      },
    });
  });

  it("is scoped to the one asked for, with only the hats worn there", async () => {
    const grants = allOf(
      workforceManagerOf(acme.id),
      payrollManagerOf(brightside.id),
      ownerOf(granite.id),
    );

    expect((await sectionsOf(grants)).accounts).toMatchObject({
      scoped: null,
      hats: {
        workforce: [acme.id, granite.id],
        payroll: [brightside.id, granite.id],
      },
    });
    expect((await sectionsOf(grants, acme.id)).accounts).toMatchObject({
      active: [acme, brightside, granite],
      scoped: acme,
      hats: { workforce: [acme.id], payroll: [] },
    });
    expect((await sectionsOf(grants, brightside.id)).accounts).toMatchObject({
      scoped: brightside,
      hats: { workforce: [], payroll: [brightside.id] },
    });
    expect((await sectionsOf(grants, granite.id)).accounts).toMatchObject({
      scoped: granite,
      hats: { workforce: [granite.id], payroll: [granite.id] },
    });
  });

  it("is there, empty, for an Account team that covers none", async () => {
    expect((await sectionsOf(accountTeamMemberOf())).accounts).toEqual({
      active: [],
      archived: [],
      scoped: null,
      managesWorkers: false,
      hats: { workforce: [], payroll: [] },
    });
  });

  it("holds covered Accounts beside those the User is a member of, each with its own hats", async () => {
    const grants = allOf(
      accountTeamMemberOf(acme.id),
      workforceManagerOf(granite.id),
      plainMemberOf(brightside.id),
    );

    expect((await sectionsOf(grants)).accounts).toMatchObject({
      active: [acme, brightside, granite],
      hats: {
        workforce: [granite.id],
        payroll: [acme.id],
      },
    });
    expect((await sectionsOf(grants, acme.id)).accounts).toMatchObject({
      scoped: acme,
      hats: { workforce: [], payroll: [acme.id] },
    });
  });

  it("is scoped to the one asked for of 8, and to none of 9", async () => {
    const eight = activeAccounts(8);
    const nine = activeAccounts(9);

    expect(
      (await sectionsOf(ownerOf(...eight, ivyCourt.id), acme.id)).accounts,
    ).toMatchObject({ scoped: acme });

    const accounts = (
      await sectionsOf(testFga("mei@example.com", ownerOf(...nine)), acme.id)
    ).accounts;
    expect(accounts).toMatchObject({ scoped: null });
    expect(accounts).toHaveProperty("active.length", 9);
    expect(accounts).toHaveProperty("hats.payroll.length", 9);
  });

  it.each([
    ["one that isn't there", "nonsense"],
    ["an Archived one", ivyCourt.id],
    ["one the User can't view", brightside.id],
    ["an empty one", ""],
  ])("covers them all when asked for %s", async (_, id) => {
    expect(
      (await sectionsOf(ownerOf(acme.id, granite.id, ivyCourt.id), id))
        .accounts,
    ).toMatchObject({
      scoped: null,
      hats: { workforce: [acme.id, granite.id] },
    });
  });

  it("is scoped to the only one not Archived, whichever is asked for", async () => {
    const grants = ownerOf(acme.id, ivyCourt.id);
    expect((await sectionsOf(grants)).accounts).toMatchObject({ scoped: acme });
    expect((await sectionsOf(grants, ivyCourt.id)).accounts).toMatchObject({
      scoped: acme,
    });
  });

  it("wears no hats on Archived Accounts alone", async () => {
    expect((await sectionsOf(ownerOf(ivyCourt.id))).accounts).toEqual({
      active: [],
      archived: [ivyCourt],
      scoped: null,
      managesWorkers: true,
      hats: { workforce: [], payroll: [] },
    });
  });

  it("wears no hats as an Account member with neither role", async () => {
    expect((await sectionsOf(plainMemberOf(acme.id))).accounts).toMatchObject({
      active: [acme],
      hats: { workforce: [], payroll: [] },
    });
  });

  it("names an Account by its id while the Copy lacks its name, or it", async () => {
    await db
      .updateTable("accountCopies")
      .set({ name: null })
      .where("id", "=", acme.id)
      .execute();

    expect(
      (await sectionsOf(ownerOf(acme.id, "01M9H0ME0000000000000NEW01")))
        .accounts,
    ).toMatchObject({
      active: [
        { id: acme.id, name: acme.id },
        {
          id: "01M9H0ME0000000000000NEW01",
          name: "01M9H0ME0000000000000NEW01",
        },
      ],
    });
  });
});

describe("the My work section", () => {
  it("is none for a User who isn't a Worker", async () => {
    expect((await sectionsOf(ownerOf(acme.id))).worker).toBeNull();
  });

  it("holds the User's own Worker, with their Account", async () => {
    expect((await sectionsOf(workerIs(sanne))).worker).toEqual({
      id: sanne,
      name: "Sanne Visser",
      status: "Active",
      country: "NL",
      accountName: "Acme Construction",
      archived: false,
    });
  });

  it("has no Account for an Unallocated Worker", async () => {
    const hannah = workers.find(({ name }) => name === "Hannah Price")!.id;
    expect((await sectionsOf(workerIs(hannah))).worker).toMatchObject({
      accountName: null,
      archived: false,
    });
  });

  it("holds an Archived Worker", async () => {
    expect(
      (await sectionsOf(workerIs(archivedWorker.id))).worker,
    ).toMatchObject({ name: "Gwen Howells", archived: true });
  });

  it("goes by its id while the Copy lacks it", async () => {
    expect(
      (await sectionsOf(workerIs("01M9H0ME0000000000000NEW02"))).worker,
    ).toEqual({
      id: "01M9H0ME0000000000000NEW02",
      name: "01M9H0ME0000000000000NEW02",
      status: null,
      country: null,
      accountName: undefined,
      archived: false,
    });
  });
});

describe("the Workers you cover section", () => {
  it("is none for a User in no HR team, whomever else they see", async () => {
    expect(
      (await sectionsOf(allOf(ownerOf(acme.id), workerIs(sanne))))
        .coveredWorkers,
    ).toBeNull();
  });

  it("holds only the Workers their teams cover, not their Account's or their own", async () => {
    const emily = workers.find(({ name }) => name === "Emily Carter")!.id;
    const grants = allOf(
      ownerOf(acme.id),
      workerIs(sanne),
      hrTeamMemberOf(emily),
    );

    expect(await sectionsOf(grants)).toMatchObject({
      accounts: { active: [acme] },
      worker: { id: sanne },
      coveredWorkers: [emily],
    });
  });

  it("is there, empty, for a team that covers nobody", async () => {
    expect((await sectionsOf(hrTeamMemberOf())).coveredWorkers).toEqual([]);
  });
});

describe("the sections, while FGA doesn't answer", () => {
  const both = allOf(ownerOf(acme.id), workerIs(sanne));

  it("says nothing of who the User is without the BatchCheck", async () => {
    const fga = testFga(email, both, ["batchCheck"]);
    await expect(askHats(fga.asker())).rejects.toThrow(FgaUnavailable);
  });

  it("serves lists cached long ago", async () => {
    const fga = testFga(email, both);
    const before = await sectionsOf(fga);

    vi.setSystemTime(new Date("2027-06-12T12:00:00Z"));
    fga.silent = new Set(["worker", "account"]);

    expect(await sectionsOf(fga)).toEqual(before);
  });

  it("fails only the section whose lists were never cached", async () => {
    expect(await sectionsOf(testFga(email, both, ["account"]))).toEqual({
      accounts: "unavailable",
      worker: expect.objectContaining({ id: sanne }),
      coveredWorkers: null,
    });
    await db
      .updateTable("listCache")
      .set({ email: "someone@example.com" })
      .execute();
    expect(await sectionsOf(testFga(email, both, ["worker"]))).toEqual({
      accounts: expect.objectContaining({ scoped: acme }),
      worker: "unavailable",
      coveredWorkers: null,
    });
  });

  it("fails the Workers an HR team covers alone", async () => {
    const all = allOf(both, hrTeamMemberOf(sanne));

    expect(
      await sectionsOf(testFga(email, all, ["covered_by_hr"])),
    ).toMatchObject({
      accounts: { scoped: acme },
      worker: { id: sanne },
      coveredWorkers: "unavailable",
    });
  });

  it("has no Accounts section to fail for a User with no hat on one", async () => {
    expect(
      await sectionsOf(testFga(email, workerIs(sanne), ["account"])),
    ).toMatchObject({ accounts: null, worker: { id: sanne } });
  });
});
