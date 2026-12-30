// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { approvalWorkflowChangedDetail } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { type ApprovalStep, defaultSteps } from "../lib/approval-steps.ts";
import { waitingForLocks } from "../test/lock-waits.ts";
import { readStepsToFollow } from "./approval-workflows.server.ts";
import { createApprovalsData } from "./approvals.server.ts";
import { createPoliciesData } from "./policies.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const person = (name: string) => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@example.com`,
});
const priya = person("Priya");
const hana = person("Hana");

let publisher = memoryPublisher<TimeEvent>();
const as = (author: typeof priya) => createApprovalsData(db, author, publisher);

const acme = seededAccount("Acme Construction");
const worker = seededWorkers.find(({ accountId }) => accountId === acme)!.id;

const managers: ApprovalStep = { approvers: [{ kind: "workforce_manager" }] };
const hrs: ApprovalStep = { approvers: [{ kind: "hr_manager" }] };
const owners: ApprovalStep = { approvers: [{ kind: "account_owner" }] };

const version = async () => (await as(priya).findWorkflow(acme))!.version;
/** Saves from a page opened just now. */
const save = async (author: typeof priya, steps: ApprovalStep[] | null) =>
  as(author).saveWorkflow({ accountId: acme, steps, version: await version() });
const followed = () => readStepsToFollow(db, worker);

const setArchived = (archived: boolean) =>
  db
    .updateTable("accountCopies")
    .set({ archived })
    .where("id", "=", acme)
    .execute();

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
});
afterEach(async () => {
  await setArchived(false);
  await save(priya, null);
});

describe("saving an Account’s own steps", () => {
  it("has requests made from then on follow them, and says so", async () => {
    expect(await save(priya, [managers, hrs])).toEqual({ ok: true });

    expect(await followed()).toEqual([managers, hrs]);
    expect(await as(priya).findWorkflow(acme)).toMatchObject({
      own: true,
      steps: [managers, hrs],
    });
    const [event, ...others] = publisher.published;
    expect(others).toEqual([]);
    expect(event).toMatchObject({
      source: "poc.time",
      detailType: "Approval workflow changed",
    });
    expect(
      approvalWorkflowChangedDetail.strict().parse(event!.detail),
    ).toMatchObject({
      by: priya,
      accountId: acme,
      accountName: "Acme Construction",
      workflow: "own",
      path: `/approvals/${acme}`,
    });
  });

  it("keeps both of a step’s conditions, on Leave and Absence alike", async () => {
    const policies = createPoliciesData(db, priya, publisher);
    const typeIds: string[] = [];
    for (const family of ["leave", "absence"] as const) {
      const added = await policies.addType({ name: `Some ${family}`, family });
      if (!added.ok) throw new Error("The Type was refused");
      typeIds.push(added.value.id);
    }
    const steps = [managers, { ...hrs, typeIds, atLeastDays: 10 }];

    expect(await save(priya, steps)).toEqual({ ok: true });
    expect(await followed()).toEqual(steps);
  });

  it("goes back to the default", async () => {
    await save(priya, [managers, hrs]);
    publisher = memoryPublisher<TimeEvent>();
    expect(await save(hana, null)).toEqual({ ok: true });

    expect(await followed()).toEqual(defaultSteps);
    expect(await as(priya).findWorkflow(acme)).toMatchObject({ own: false });
    expect(publisher.published.map(({ detail }) => detail)).toMatchObject([
      { by: hana, workflow: "default" },
    ]);
  });

  it("announces and records nothing where nothing changes", async () => {
    await save(priya, [managers, hrs]);
    publisher = memoryPublisher<TimeEvent>();
    const lines = await as(priya).workflowChanges(acme);
    const at = await version();

    expect(await save(priya, [managers, hrs])).toEqual({ ok: true });
    expect(await version()).toBe(at);
    expect(await as(priya).workflowChanges(acme)).toEqual(lines);
    expect(publisher.published).toEqual([]);
  });
});

describe("a save that’s refused", () => {
  it("is one from a page opened before someone else’s", async () => {
    const opened = await version();
    await save(priya, [managers, hrs]);

    expect(
      await as(hana).saveWorkflow({
        accountId: acme,
        steps: [owners],
        version: opened,
      }),
    ).toEqual({ ok: false, failure: "changed" });
    expect(await followed()).toEqual([managers, hrs]);
  });

  it("is one from before the Account went back to the default", async () => {
    await save(priya, [managers, hrs]);
    const opened = await version();
    await save(priya, null);

    expect(
      await as(hana).saveWorkflow({
        accountId: acme,
        steps: [owners],
        version: opened,
      }),
    ).toEqual({ ok: false, failure: "changed" });
  });

  it("is the second of two at once, the Account’s first included", async () => {
    const cobalt = seededAccount("Cobalt Facilities");
    const first = [managers, hrs];
    const results = await owner.transaction().execute(async (trx) => {
      await trx
        .selectFrom("accountCopies")
        .select("id")
        .where("id", "=", cobalt)
        .forUpdate()
        .execute();
      const one = as(priya).saveWorkflow({
        accountId: cobalt,
        steps: first,
        version: 0,
      });
      await waitingForLocks(owner, 1);
      const other = as(hana).saveWorkflow({
        accountId: cobalt,
        steps: [owners],
        version: 0,
      });
      await waitingForLocks(owner, 2);
      return { one, other };
    });

    expect(await results.one).toEqual({ ok: true });
    expect(await results.other).toEqual({ ok: false, failure: "changed" });
    expect((await as(priya).findWorkflow(cobalt))!.steps).toEqual(first);
  });

  it("is any while the Account is Archived, whose own apply again on restore", async () => {
    await save(priya, [managers, hrs]);
    await setArchived(true);

    expect(await save(priya, [owners])).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(await save(priya, null)).toEqual({ ok: false, failure: "archived" });
    expect(await followed()).toEqual(defaultSteps);

    await setArchived(false);
    expect(await followed()).toEqual([managers, hrs]);
  });

  it.each<[string, ApprovalStep[]]>([
    ["has no steps", []],
    ["has more than five", Array.from({ length: 6 }, () => managers)],
    ["has a step naming nobody", [managers, { approvers: [] }]],
    ["has conditions on every step", [{ ...managers, atLeastDays: 5 }]],
    ["lists no Types", [managers, { ...hrs, typeIds: [] }]],
    ["counts less than a day", [managers, { ...hrs, atLeastDays: 0 }]],
    [
      "names a Type there isn’t",
      [managers, { ...hrs, typeIds: ["01KH0000000000000000000000"] }],
    ],
    [
      "names a kind of approver there isn’t",
      [managers, { approvers: [{ kind: "payroll_manager" }] }],
    ],
  ])("is one that %s", async (_, steps) => {
    expect(await save(priya, steps)).toEqual({ ok: false, failure: "invalid" });
    expect(await followed()).toEqual(defaultSteps);
    expect(publisher.published).toEqual([]);
  });

  it("is one of an Account there isn’t", async () => {
    expect(
      await as(priya).saveWorkflow({
        accountId: "nowhere",
        steps: [managers],
        version: 0,
      }),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});

it("keeps every change in History, newest first, with the steps it left", async () => {
  const harbour = seededAccount("Harbour Property Group");
  const saveAs = async (author: typeof priya, steps: ApprovalStep[] | null) =>
    as(author).saveWorkflow({
      accountId: harbour,
      steps,
      version: (await as(author).findWorkflow(harbour))!.version,
    });
  await saveAs(priya, [managers, hrs]);
  await saveAs(hana, [managers]);
  await saveAs(priya, null);

  const changes = await as(hana).workflowChanges(harbour);
  expect(changes).toMatchObject([
    { by: "Priya", did: "wentBack", steps: null },
    { by: "Hana", did: "changed", steps: [managers] },
    { by: "Priya", did: "setUp", steps: [managers, hrs] },
  ]);
  // Its Users' emails stay on the server.
  expect(JSON.stringify(changes)).not.toContain("@");
});
