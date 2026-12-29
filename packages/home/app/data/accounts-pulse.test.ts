import { accounts as seededAccounts } from "@poc/account/seed";
import type { Grants } from "@poc/fga/testing";
import { payGroups } from "@poc/worker/seeded-entities";
import type { Updateable } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import {
  archivedAccount,
  archivedLegalEntity,
  archivedPayGroup,
  archivedWorker,
} from "../../db/seeded-local-copies.ts";
import type { WorkerCopies } from "../../db/types.ts";
import {
  accountTeamMemberOf,
  allOf,
  ownerOf,
  payrollManagerOf,
  plainMemberOf,
  testFga,
  workforceManagerOf,
} from "../test/fga.ts";
import { seededOn } from "../test/seeded.ts";
import { createDashboardData } from "./dashboard.server.ts";
import { askHats } from "./sections.server.ts";

const today = "2027-03-10";
let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  db = await seededOn(today);
});

const accountId = (name: string) =>
  seededAccounts.find((each) => each.name === name)!.id;
const acme = accountId("Acme Construction");
const brightside = accountId("Brightside Homes");
// Has no Legal Entity: Recipher Ltd pays its one Worker in a Pay group.
const cobalt = accountId("Cobalt Facilities");
const granite = accountId("Granite & Co");
const harbour = accountId("Harbour Property Group");

/** How many Users have asked: each a new one, so no list is cached. */
let users = 0;

async function pulseOf(grants: Grants, asked: string | null = null) {
  const data = createDashboardData(db);
  const asker = testFga(`user-${(users += 1)}@example.com`, grants).asker();
  const { accounts } = await data.getSections(
    asker,
    await askHats(asker),
    asked,
  );
  if (accounts === null || accounts === "unavailable") {
    throw new Error("The User has no Accounts section");
  }
  return data.getAccountsPulse(accounts.hats, today);
}

const change = (name: string, fields: Updateable<WorkerCopies>) =>
  db
    .updateTable("workerCopies")
    .set(fields)
    .where("name", "=", name)
    .executeTakeFirstOrThrow();

const payGroupOf = (name: string) =>
  db
    .selectFrom("payGroupCopies")
    .innerJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "payGroupCopies.legalEntityId",
    )
    .select("payGroupCopies.id")
    .where("legalName", "=", name)
    .executeTakeFirstOrThrow();

const seen = ({ payroll }: Awaited<ReturnType<typeof pulseOf>>) => ({
  payRuns: payroll?.activePayRuns.map((run) => run.legalEntity),
  legalEntities: payroll?.entities.listed.map((each) => each.legalName),
});

describe("the hats", () => {
  it("give an Account Owner what both managers of it see", async () => {
    const owner = await pulseOf(ownerOf(acme, cobalt));

    expect(owner.workforce).toEqual(
      (await pulseOf(workforceManagerOf(acme, cobalt))).workforce,
    );
    expect(owner.payroll).toEqual(
      (await pulseOf(payrollManagerOf(acme, cobalt))).payroll,
    );
    expect(owner.workforce).not.toBeNull();
    expect(owner.payroll).not.toBeNull();
  });

  it("give each manager nothing of the other's, and a plain member nothing", async () => {
    expect((await pulseOf(workforceManagerOf(acme))).payroll).toBeNull();
    expect((await pulseOf(payrollManagerOf(acme))).workforce).toBeNull();
    expect(await pulseOf(plainMemberOf(acme))).toEqual({
      payroll: null,
      workforce: null,
    });
  });

  it("give an Account team member what a Payroll manager sees, and nothing of the Workers", async () => {
    const covering = await pulseOf(accountTeamMemberOf(acme, cobalt));

    expect(covering.payroll).toEqual(
      (await pulseOf(payrollManagerOf(acme, cobalt))).payroll,
    );
    expect(seen(covering).legalEntities).toContain("Acme Construction Ltd");
    expect(covering.workforce).toBeNull();
  });

  it("give nothing of an Archived Account", async () => {
    expect(await pulseOf(ownerOf(archivedAccount.id))).toEqual({
      payroll: null,
      workforce: null,
    });
  });

  const mixed = allOf(workforceManagerOf(acme), payrollManagerOf(brightside));

  it("count only on the Accounts they're worn on", async () => {
    const pulse = await pulseOf(mixed);

    // Acme's 7 Workers, none of Brightside's 6.
    expect(pulse.workforce?.workers.total).toBe(7);
    // Brightside's Pay runs and Legal Entities, none of Acme's.
    expect(seen(pulse)).toEqual({
      payRuns: ["Brightside Homes, Inc."],
      legalEntities: ["Brightside Homes, Inc."],
    });
  });

  it("are only those worn on the Account asked for", async () => {
    const atAcme = await pulseOf(mixed, acme);
    expect(atAcme.workforce?.workers.total).toBe(7);
    expect(atAcme.payroll).toBeNull();

    const atBrightside = await pulseOf(mixed, brightside);
    expect(atBrightside.workforce).toBeNull();
    expect(seen(atBrightside).payRuns).toEqual(["Brightside Homes, Inc."]);
  });

  it("show nothing more when asked for someone else's Account, or an Archived one", async () => {
    const grants = ownerOf(acme, brightside, archivedAccount.id);
    const all = await pulseOf(grants);

    for (const id of [granite, archivedAccount.id, "nonsense"]) {
      expect(await pulseOf(grants, id)).toEqual(all);
    }
  });
});

describe("a Payroll manager's Pay runs", () => {
  it("are their Account's, and its Employer of record's, the Overdue and Blocked first", async () => {
    const { payroll } = await pulseOf(payrollManagerOf(acme));

    expect(
      payroll?.activePayRuns.map(
        ({ legalEntity, belongsTo, overdue, status, archived }) => [
          legalEntity,
          belongsTo?.kind,
          overdue,
          status,
          archived,
        ],
      ),
    ).toEqual([
      ["Acme Construction Ireland Ltd", "account", true, "blocked", false],
      ["Acme Construction Ltd", "account", true, "in-progress", false],
      // Still active, though its Legal Entity and Pay group are Archived.
      ["Acme Construction (Wales) Ltd", "account", false, "in-progress", true],
      ["Recipher B.V.", "employerOfRecord", false, "not-started", false],
    ]);
    expect(payroll?.payRuns).toEqual({ active: 4, overdue: 2, blocked: 1 });
  });

  it("follow the Account asked for, the Employer of record's too", async () => {
    const grants = payrollManagerOf(acme, cobalt, granite);

    const atCobalt = await pulseOf(grants, cobalt);
    expect(atCobalt.payroll?.payRuns).toEqual({
      active: 2,
      overdue: 0,
      blocked: 0,
    });
    expect(seen(atCobalt).payRuns).toEqual(["Recipher Ltd", "Recipher Ltd"]);
    expect(seen(await pulseOf(grants, granite)).payRuns).toEqual([
      "Granite & Co Pty Ltd",
    ]);
    expect((await pulseOf(grants)).payroll?.payRuns.active).toBe(7);
  });

  it("are an Internal Legal Entity's only in the Pay groups that pay their Workers", async () => {
    // Recipher Ltd's other Pay group, which pays none of Cobalt's.
    const weekly = payGroups.find(({ name }) => name === "Weekly hourly")!.id;
    await db
      .insertInto("payRunCopies")
      .values({
        id: "weekly",
        payGroupId: weekly,
        cycleKind: "regular",
        payDate: "2027-03-12",
        status: "blocked",
        milestones: "[]",
        version: 1,
      })
      .execute();
    const cobaltSees = async () =>
      (await pulseOf(payrollManagerOf(cobalt))).payroll;

    expect((await cobaltSees())?.payRuns).toMatchObject({
      active: 2,
      blocked: 0,
    });
    expect((await cobaltSees())?.entities).toMatchObject({ payGroups: 1 });

    await change("Priyanka Nair", { payGroupId: weekly });

    expect((await cobaltSees())?.payRuns).toMatchObject({
      active: 3,
      blocked: 1,
    });
    expect((await cobaltSees())?.entities).toMatchObject({ payGroups: 2 });
  });

  it.each<[string, Updateable<WorkerCopies>]>([
    ["is Archived", { archived: true }],
    ["moves to another Account", { accountId: brightside }],
    ["leaves every Account", { accountId: null }],
    ["leaves the Pay group", { payGroupId: null }],
  ])(
    "lose their Employer of record's, and it, once the one Worker there %s",
    async (_, fields) => {
      expect(seen(await pulseOf(payrollManagerOf(cobalt)))).toEqual({
        payRuns: ["Recipher Ltd", "Recipher Ltd"],
        legalEntities: ["Recipher Ltd"],
      });

      await change("Emily Carter", fields);

      expect(seen(await pulseOf(payrollManagerOf(cobalt)))).toEqual({
        payRuns: [],
        legalEntities: [],
      });
    },
  );

  it("are none of another Account's, though a Worker of theirs is in its Pay group", async () => {
    // Misassigned: only an Internal Legal Entity is an Employer of record.
    const { id: payGroupId } = await payGroupOf("Brightside Homes, Inc.");
    await change("Emily Carter", { payGroupId });

    expect(seen(await pulseOf(payrollManagerOf(cobalt)))).toEqual({
      payRuns: [],
      legalEntities: [],
    });
  });

  it("are none whose Legal Entity Home's Copies don't hold", async () => {
    await change("Emily Carter", { payGroupId: "not copied" });
    await db
      .insertInto("payRunCopies")
      .values({
        id: "ahead of Entities",
        payGroupId: "not copied",
        cycleKind: "regular",
        payDate: "2027-03-12",
        status: "blocked",
        milestones: "[]",
        version: 1,
      })
      .execute();

    expect((await pulseOf(payrollManagerOf(cobalt))).payroll?.payRuns).toEqual({
      active: 0,
      overdue: 0,
      blocked: 0,
    });
  });
});

describe("a Payroll manager's Legal Entities", () => {
  it("are their Accounts' and their Employers of record, by name, with the Pay groups they see", async () => {
    const { payroll } = await pulseOf(payrollManagerOf(acme));

    expect(payroll?.entities).toEqual({
      legalEntities: 4,
      employersOfRecord: 1,
      payGroups: 5,
      listed: [
        expect.objectContaining({
          legalName: "Acme Construction Ireland Ltd",
          country: "IE",
          payGroups: 1,
        }),
        expect.objectContaining({
          legalName: "Acme Construction Ltd",
          payGroups: 2,
        }),
        {
          id: expect.any(String),
          legalName: "Acme Construction (Scotland) Ltd",
          country: "GB",
          belongsTo: { kind: "account", name: "Acme Construction" },
          payGroups: 1,
        },
        {
          id: expect.any(String),
          legalName: "Recipher B.V.",
          country: "NL",
          belongsTo: { kind: "employerOfRecord" },
          payGroups: 1,
        },
      ],
    });
  });

  it("list five at most, and count them all", async () => {
    const { payroll } = await pulseOf(payrollManagerOf(acme, harbour, granite));

    expect(payroll?.entities.legalEntities).toBe(7);
    expect(payroll?.entities.listed).toHaveLength(5);
  });

  it("leave Archived Legal Entities and Pay groups out", async () => {
    // Restored alone, its Pay group still Archived.
    await db
      .updateTable("legalEntityCopies")
      .set({ archived: false })
      .where("id", "=", archivedLegalEntity.id)
      .execute();
    let { payroll } = await pulseOf(payrollManagerOf(acme));
    expect(payroll?.entities).toMatchObject({ legalEntities: 5, payGroups: 5 });
    expect(
      payroll?.entities.listed.find(({ id }) => id === archivedLegalEntity.id)
        ?.payGroups,
    ).toBe(0);

    // And its Pay group alone, whose Legal Entity is Archived.
    await db
      .updateTable("legalEntityCopies")
      .set({ archived: true })
      .where("id", "=", archivedLegalEntity.id)
      .execute();
    await db
      .updateTable("payGroupCopies")
      .set({ archived: false })
      .where("id", "=", archivedPayGroup.id)
      .execute();
    ({ payroll } = await pulseOf(payrollManagerOf(acme)));
    expect(payroll?.entities).toMatchObject({ legalEntities: 4, payGroups: 5 });
  });
});

describe("a Workforce manager's Workers", () => {
  it("are counted, not the Archived, with those On leave and Inactive", async () => {
    await change("Lotte Peeters", { status: "Inactive" });

    expect(
      (await pulseOf(workforceManagerOf(cobalt))).workforce?.workers,
    ).toEqual({ total: 14, onLeave: 1, inactive: 1 });
    expect(
      (await pulseOf(workforceManagerOf(acme))).workforce?.workers,
    ).toEqual({ total: 7, onLeave: 0, inactive: 0 });
    await db
      .updateTable("workerCopies")
      .set({ archived: false })
      .where("id", "=", archivedWorker.id)
      .execute();
    expect(
      (await pulseOf(workforceManagerOf(acme))).workforce?.workers,
    ).toEqual({ total: 8, onLeave: 0, inactive: 1 });
  });

  it("who start and leave soon are only their Accounts', never the Unallocated", async () => {
    const changes = async (...args: Parameters<typeof pulseOf>) => {
      const { workforce } = await pulseOf(...args);
      return {
        starters: workforce?.starters.map(({ name }) => name),
        leavers: workforce?.leavers.map(({ name }) => name),
      };
    };
    const grants = workforceManagerOf(acme, cobalt);

    expect(await changes(grants)).toEqual({
      starters: ["José Alvarado", "Priyanka Nair", "Maja Nyström"],
      leavers: ["Nguyễn Thị Lan", "Jonas Weber"],
    });
    expect(await changes(grants, acme)).toEqual({
      starters: ["José Alvarado"],
      leavers: ["Nguyễn Thị Lan"],
    });
    expect(await changes(workforceManagerOf(granite))).toEqual({
      starters: [],
      leavers: [],
    });
  });
});
