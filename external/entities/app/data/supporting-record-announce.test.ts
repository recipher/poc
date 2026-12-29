// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { SupplementaryCycleInput } from "./supplementary-cycles.server.ts";

// The cases add, edit, Archive and restore the records Track keeps
// Copies of: Operations teams, Payroll providers, Supplementary cycles and
// Off-cycles. They get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

let publisher = memoryPublisher<EntitiesEvent>();
let data = createEntitiesData(db, alice, publisher);

beforeEach(() => {
  publisher = memoryPublisher<EntitiesEvent>();
  data = createEntitiesData(db, alice, publisher);
});

/** What's left in the outbox. */
async function outbox() {
  return db.selectFrom("outbox").select("detailType").execute();
}

/** Each Event published, by its detail-type, with its `detail`. */
const published = () =>
  publisher.published.map(({ source, detailType, detail }) => ({
    source,
    detailType,
    detail,
  }));

describe("announcing Operations teams", () => {
  it("announces an add, an edit with the changed fields' before, an Archive and a restore, each a version on", async () => {
    const name = `Team ${newId()}`;

    const added = await data.addOperationsTeam({
      name,
      kind: "payroll",
      country: "GB",
      region: null,
    });
    if (!added.ok) throw new Error(added.failure);
    const { id } = added.value;
    await data.editOperationsTeam(id, {
      name,
      country: "GB",
      region: "GB-SCT",
    });
    // An edit that changes nothing announces nothing.
    await data.editOperationsTeam(id, {
      name,
      country: "GB",
      region: "GB-SCT",
    });
    await data.archiveOperationsTeam(id);
    await data.archiveOperationsTeam(id);
    await data.restoreOperationsTeam(id);
    await data.restoreOperationsTeam(id);

    const team = (version: number, region: string | null, archived = false) =>
      ({
        id,
        name,
        kind: "payroll",
        country: "GB",
        region,
        members: [],
        archived,
        version,
        updatedAt: iso,
        updatedBy: alice,
      }) as const;
    expect(published()).toEqual([
      {
        source: "poc.entities",
        detailType: "Operations team added",
        detail: { id: ulid, by: alice, operationsTeam: team(1, null) },
      },
      {
        source: "poc.entities",
        detailType: "Operations team changed",
        detail: {
          id: ulid,
          by: alice,
          operationsTeam: team(2, "GB-SCT"),
          before: { region: null },
        },
      },
      {
        source: "poc.entities",
        detailType: "Operations team archived",
        detail: {
          id: ulid,
          by: alice,
          operationsTeam: team(3, "GB-SCT", true),
          before: { archived: false },
        },
      },
      {
        source: "poc.entities",
        detailType: "Operations team restored",
        detail: {
          id: ulid,
          by: alice,
          operationsTeam: team(4, "GB-SCT"),
          before: { archived: true },
        },
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces nothing for an Archive it refuses", async () => {
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "GB");
    const legalEntity = await data.findLegalEntity(legalEntityId);
    const before = publisher.published.length;

    const archived = await data.archiveOperationsTeam(
      legalEntity!.operationsTeam!.id,
    );

    expect(archived).toMatchObject({ ok: false });
    expect(publisher.published).toHaveLength(before);
  });
});

describe("announcing Payroll providers", () => {
  it("announces an add, an edit, an Archive and a restore, each a version on, and nothing for an edit it refuses", async () => {
    const name = `Payroll ${newId()}`;
    const input = {
      name,
      kind: "external",
      country: "IE",
      region: null,
    } as const;

    const added = await data.addPayrollProvider(input);
    if (!added.ok) throw new Error(added.failure);
    const { id } = added.value;
    await data.editPayrollProvider(id, { ...input, kind: "internal" });
    await data.archivePayrollProvider(id);
    expect(
      await data.editPayrollProvider(id, { ...input, name: "Refused" }),
    ).toMatchObject({ ok: false, failure: "archived" });
    await data.restorePayrollProvider(id);

    expect(
      published().map(({ detailType, detail }) => ({
        detailType,
        payrollProvider:
          "payrollProvider" in detail ? detail.payrollProvider : undefined,
        before: "before" in detail ? detail.before : undefined,
      })),
    ).toEqual([
      {
        detailType: "Payroll provider added",
        payrollProvider: {
          id,
          name,
          kind: "external",
          country: "IE",
          region: null,
          members: [],
          overseasBasis: null,
          archived: false,
          version: 1,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: undefined,
      },
      {
        detailType: "Payroll provider changed",
        payrollProvider: expect.objectContaining({
          kind: "internal",
          version: 2,
        }),
        before: { kind: "external" },
      },
      {
        detailType: "Payroll provider archived",
        payrollProvider: expect.objectContaining({
          archived: true,
          version: 3,
        }),
        before: { archived: false },
      },
      {
        detailType: "Payroll provider restored",
        payrollProvider: expect.objectContaining({
          name,
          archived: false,
          version: 4,
        }),
        before: { archived: true },
      },
    ]);
    expect(await outbox()).toEqual([]);
  });
});

describe("announcing Supplementary cycles", () => {
  it("announces an add, edits, an Archive and a restore, each a version on, the before only of what it carries", async () => {
    const added = await addSchedulablePayGroup(owner, data, "IE");
    const { legalEntityId, payGroupId } = added;
    const { cycleId, milestoneSetId } = await addSupplementaryCycle(
      owner,
      data,
      added,
    );
    const input: SupplementaryCycleInput = {
      name: "Quarterly bonus",
      frequency: "quarterly",
      periodStart: "2026-01-01",
      rule: { kind: "last-day" },
      milestoneSetId,
    };
    const edit = (changes: Partial<SupplementaryCycleInput>) =>
      data.editSupplementaryCycle(legalEntityId, payGroupId, cycleId, {
        ...input,
        ...changes,
      });

    await edit({});
    await edit({ rule: { kind: "days-before-end", days: 2 } });
    await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);
    await data.restoreSupplementaryCycle(legalEntityId, payGroupId, cycleId);

    expect(
      published()
        .filter(({ detailType }) => detailType.startsWith("Supplementary"))
        .map(({ detailType, detail }) => ({
          detailType,
          supplementaryCycle:
            "supplementaryCycle" in detail
              ? detail.supplementaryCycle
              : undefined,
          before: "before" in detail ? detail.before : undefined,
        })),
    ).toEqual([
      {
        detailType: "Supplementary cycle added",
        supplementaryCycle: {
          id: cycleId,
          payGroupId,
          name: expect.stringMatching(/^Bonus /),
          frequency: "quarterly",
          archived: false,
          version: 1,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: undefined,
      },
      {
        detailType: "Supplementary cycle changed",
        supplementaryCycle: expect.objectContaining({
          name: "Quarterly bonus",
          version: 2,
        }),
        before: { name: expect.stringMatching(/^Bonus /) },
      },
      {
        // Its Pay date rule, which its Events don't carry.
        detailType: "Supplementary cycle changed",
        supplementaryCycle: expect.objectContaining({ version: 3 }),
        before: undefined,
      },
      {
        detailType: "Supplementary cycle archived",
        supplementaryCycle: expect.objectContaining({
          archived: true,
          version: 4,
        }),
        before: { archived: false },
      },
      {
        detailType: "Supplementary cycle restored",
        supplementaryCycle: expect.objectContaining({
          archived: false,
          version: 5,
        }),
        before: { archived: true },
      },
    ]);
    expect(await outbox()).toEqual([]);
  });
});

describe("announcing Off-cycles", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces an add, edits, an Archive and a restore, each a version on, the before only of what it carries", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "IS");
    await holdCountryYears(owner, "IS", { 2026: {}, 2027: {} });
    const milestoneSetId = await addMilestoneSet(owner, {
      name: `Off-cycle set ${newId()}`,
      frequency: null,
      milestones: [funding, payDateMilestone],
    });
    const input = { name: "Retention", payDate: "2027-01-15", milestoneSetId };
    const added = await data.addOffCycle(payGroupId, input);
    if (!added.ok) throw new Error(added.failure);
    const { id } = added.value.offCycle;

    await data.editOffCycle(payGroupId, id, { ...input, name: "Retention" });
    await data.editOffCycle(payGroupId, id, { ...input, name: "Bonus" });
    await data.editOffCycle(payGroupId, id, {
      ...input,
      name: "Bonus",
      payDate: "2027-01-20",
    });
    await data.archiveOffCycle(payGroupId, id);
    await data.restoreOffCycle(payGroupId, id);

    expect(
      published()
        .filter(({ detailType }) => detailType.startsWith("Off-cycle"))
        .map(({ detailType, detail }) => ({
          detailType,
          offCycle: "offCycle" in detail ? detail.offCycle : undefined,
          before: "before" in detail ? detail.before : undefined,
        })),
    ).toEqual([
      {
        detailType: "Off-cycle added",
        offCycle: {
          id,
          payGroupId,
          name: "Retention",
          archived: false,
          version: 1,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: undefined,
      },
      {
        detailType: "Off-cycle changed",
        offCycle: expect.objectContaining({ name: "Bonus", version: 2 }),
        before: { name: "Retention" },
      },
      {
        // Its Pay date, which its Events don't carry.
        detailType: "Off-cycle changed",
        offCycle: expect.objectContaining({ version: 3 }),
        before: undefined,
      },
      {
        detailType: "Off-cycle archived",
        offCycle: expect.objectContaining({ archived: true, version: 4 }),
        before: { archived: false },
      },
      {
        detailType: "Off-cycle restored",
        offCycle: expect.objectContaining({ archived: false, version: 5 }),
        before: { archived: true },
      },
    ]);
    expect(await outbox()).toEqual([]);
  });
});
