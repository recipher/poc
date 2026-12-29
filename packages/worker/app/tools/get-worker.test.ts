// @vitest-environment node
import { accounts } from "@poc/account/seed";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it, onTestFinished } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { both, hrTeamMemberOf, ownerOf, workerSelf } from "../test/fga.ts";
import { workerToolsAs } from "../test/tools.ts";
import { getWorker } from "./get-worker.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const brightside = accounts.find(({ name }) => name === "Brightside Homes")!;
const kenji = seeded.find((worker) => worker.name === "Kenji Watanabe")!;
const callum = seeded.find(({ name }) => name === "Callum Reid")!;
const unallocated = seeded.find(({ accountId }) => accountId === null)!;

/** May use Worker's Tools, as whoever may view Worker may. */
const toolUser = { "app:worker": ["can_use_tools"] };

interface Got {
  account: { id: string; name: string; link?: string } | null;
  payGroup: {
    id: string;
    name: string;
    link?: string;
    legalEntity: { id: string; name: string; link?: string } | null;
  } | null;
  employerOfRecord: { id: string; name: string; link?: string } | null;
  [field: string]: unknown;
}

/** `get_worker`'s answer for the Worker `id`, as `as` (an Administrator, unless given). */
function ask(id: string, as?: Parameters<typeof workerToolsAs>[1]) {
  return workerToolsAs(db, as).run("get_worker", { id });
}

/** `get_worker`'s result for the Worker `id`, as `as` (an Administrator, unless given). */
async function get(id: string, as?: Parameters<typeof workerToolsAs>[1]) {
  const ran = await ask(id, as);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Got), bytes: ran.bytes };
}

/** A Legal Entity and a Pay group of it in Worker's Copies, the Account's or Internal. */
async function addPayGroup(
  accountId: string | null,
  { legalName = "Brightside Homes Ltd", name = "Monthly" } = {},
) {
  const [legalEntityId, payGroupId] = [newId(), newId()];
  await owner
    .insertInto("legalEntityCopies")
    .values({
      id: legalEntityId,
      legalName,
      country: "GB",
      accountId,
      archived: false,
      version: 1,
    })
    .execute();
  await owner
    .insertInto("payGroupCopies")
    .values({
      id: payGroupId,
      legalEntityId,
      name,
      archived: false,
      version: 1,
    })
    .execute();
  return { legalEntityId, payGroupId };
}

async function payIn(workerId: string, payGroupId: string) {
  await owner
    .updateTable("workers")
    .set({ payGroupId })
    .where("id", "=", workerId)
    .execute();
}

describe("get_worker", () => {
  it("returns one Worker by id as their page shows them: Account, Start date, Leaving date and status, with a link to their page in the Shell", async () => {
    const { bytes, ...worker } = await get(kenji.id);
    expect(worker).toEqual({
      id: kenji.id,
      name: "Kenji Watanabe",
      role: "Electrician",
      status: "Active",
      location: "Osaka",
      country: "JP",
      region: "JP-27",
      email: "kenjiwatanabe@recipher.co.uk",
      startDate: "2019-09-02",
      serviceDate: null,
      leavingDate: "2027-03-31",
      account: {
        id: brightside.id,
        name: "Brightside Homes",
        link: `/account/accounts/${brightside.id}`,
      },
      payGroup: null,
      employerOfRecord: null,
      archived: false,
      link: `/worker/workers/${kenji.id}`,
    });
    expect(bytes).toBeLessThan(resultLimitBytes);
  });

  it("returns the Service date of a Worker who has one", async () => {
    await owner
      .updateTable("workers")
      .set({ serviceDate: "2016-09-02" })
      .where("id", "=", kenji.id)
      .execute();
    onTestFinished(async () => {
      await owner
        .updateTable("workers")
        .set({ serviceDate: null })
        .where("id", "=", kenji.id)
        .execute();
    });

    expect(await get(kenji.id)).toHaveProperty("serviceDate", "2016-09-02");
  });

  it("returns no Leaving date for a Worker who isn't leaving, and no Account for an Unallocated one", async () => {
    expect(await get(unallocated.id)).toMatchObject({
      leavingDate: null,
      account: null,
      employerOfRecord: null,
    });
  });

  describe("a Worker's Pay group", () => {
    const sofia = seeded.find(({ name }) => name === "Sofía Morales")!;
    let theirs: Awaited<ReturnType<typeof addPayGroup>>;
    let internal: Awaited<ReturnType<typeof addPayGroup>>;

    beforeAll(async () => {
      theirs = await addPayGroup(brightside.id);
      internal = await addPayGroup(null, {
        legalName: "Recipher Employment Ltd",
        name: "Weekly",
      });
      await payIn(sofia.id, theirs.payGroupId);
      await payIn(callum.id, internal.payGroupId);
    });

    it("is named with its Legal Entity, and no Employer of record when the Legal Entity is their Account's", async () => {
      expect(await get(sofia.id)).toMatchObject({
        payGroup: {
          id: theirs.payGroupId,
          name: "Monthly",
          legalEntity: {
            id: theirs.legalEntityId,
            name: "Brightside Homes Ltd",
          },
        },
        employerOfRecord: null,
      });
    });

    it("gives the Employer of record of an EOR worker: the Internal Legal Entity that employs them", async () => {
      expect(await get(callum.id)).toMatchObject({
        payGroup: { id: internal.payGroupId, name: "Weekly" },
        employerOfRecord: {
          id: internal.legalEntityId,
          name: "Recipher Employment Ltd",
        },
      });
    });

    it("links the Pay group and its Legal Entity to their pages in Entities for an Administrator, an Internal one included", async () => {
      expect(await get(sofia.id)).toMatchObject({
        payGroup: {
          link: `/entities/schedules/${theirs.payGroupId}`,
          legalEntity: { link: `/entities/entities/${theirs.legalEntityId}` },
        },
      });
      expect(await get(callum.id)).toMatchObject({
        payGroup: { link: `/entities/schedules/${internal.payGroupId}` },
        employerOfRecord: {
          link: `/entities/entities/${internal.legalEntityId}`,
        },
      });
    });

    it("links them for a User who may open the Legal Entity's Account's Legal Entities, as its Owner may, but never an Internal one", async () => {
      // Sofía works for another Account, and is paid by Brightside's.
      const tom = {
        grants: both(ownerOf([brightside.id]), workerSelf(sofia.id), toolUser),
      };
      expect(await get(sofia.id, tom)).toMatchObject({
        payGroup: {
          link: `/entities/schedules/${theirs.payGroupId}`,
          legalEntity: { link: `/entities/entities/${theirs.legalEntityId}` },
        },
      });
      const eor = await get(callum.id, tom);
      expect(eor.payGroup).not.toHaveProperty("link");
      expect(eor.payGroup?.legalEntity).not.toHaveProperty("link");
      expect(eor.employerOfRecord).not.toHaveProperty("link");
    });

    it("gives no link into Entities to anyone else, as the page shows them plain text", async () => {
      const themself = { grants: both(workerSelf(sofia.id), toolUser) };
      const worker = await get(sofia.id, themself);
      expect(worker.payGroup).toMatchObject({ name: "Monthly" });
      expect(worker.payGroup).not.toHaveProperty("link");
      expect(worker.payGroup?.legalEntity).not.toHaveProperty("link");
    });

    it("never says a Worker is Misassigned, nor why", async () => {
      // Kenji is in Japan and the Legal Entity in the UK: Misassigned.
      await payIn(kenji.id, theirs.payGroupId);
      const worker = await get(kenji.id);
      expect(worker.payGroup).toMatchObject({ id: theirs.payGroupId });
      expect(JSON.stringify(worker)).not.toMatch(/misassigned|mismatch/i);
      await owner
        .updateTable("workers")
        .set({ payGroupId: null })
        .where("id", "=", kenji.id)
        .execute();
    });
  });

  it("returns nothing from Notes or History, nor who last changed the Worker, nor a version", async () => {
    const author = { id: "auth0|alice", name: "Alice", email: "a@get.test" };
    await owner
      .insertInto("notes")
      .values({
        id: newId(),
        workerId: kenji.id,
        text: "Prefers the early shift",
        author,
      })
      .execute();
    const worker = await get(kenji.id);
    expect(Object.keys(worker).sort()).toEqual(
      [
        "account",
        "archived",
        "bytes",
        "country",
        "email",
        "employerOfRecord",
        "id",
        "leavingDate",
        "link",
        "location",
        "name",
        "payGroup",
        "region",
        "role",
        "serviceDate",
        "startDate",
        "status",
      ].sort(),
    );
    expect(JSON.stringify(worker)).not.toMatch(
      /early shift|updatedBy|createdBy|version|notes|history|changes/i,
    );
  });

  it("says in its description never to use the status for who's off", () => {
    expect(getWorker.description).toMatch(
      /`status` is set by hand: never use it to say who is off or on leave/,
    );
  });

  describe("as a User who sees only some Workers", () => {
    const notFound = {
      status: 200,
      refusal: {
        reason: "not_found",
        message: "No such Worker among those the User can see.",
      },
    };

    it("returns a Worker themself, with no link to an Account they may not view", async () => {
      const themself = { grants: both(workerSelf(kenji.id), toolUser) };
      const worker = await get(kenji.id, themself);
      expect(worker).toMatchObject({
        name: "Kenji Watanabe",
        account: { id: brightside.id, name: "Brightside Homes" },
        link: `/worker/workers/${kenji.id}`,
      });
      expect(worker.account).not.toHaveProperty("link");
    });

    it("answers a Worker the User may not view as it does one that doesn't exist, so it never says which", async () => {
      const themself = { grants: both(workerSelf(kenji.id), toolUser) };
      const hidden = await ask(callum.id, themself);
      expect(hidden).toEqual(notFound);
      expect(await ask("01KZZZZZZZZZZZZZZZZZZZZZZZ", themself)).toEqual(hidden);
      expect(await ask("01KZZZZZZZZZZZZZZZZZZZZZZZ")).toEqual(notFound);
    });

    it("returns a covered Worker to an HR team member, with no link to the Account, and no other Worker", async () => {
      const emily = seeded.find(({ name }) => name === "Emily Carter")!;
      const member = { grants: both(hrTeamMemberOf(["GB"]), toolUser) };

      const { account } = await get(emily.id, member);
      expect(account).toEqual({
        id: emily.accountId,
        name: accounts.find(({ id }) => id === emily.accountId)!.name,
      });
      expect(await ask(kenji.id, member)).toEqual(
        await ask("01KZZZZZZZZZZZZZZZZZZZZZZZ", member),
      );
    });

    it("returns an Account's Worker to its Owner, with the Account's link", async () => {
      const tom = { grants: both(ownerOf([brightside.id]), toolUser) };
      expect(await get(callum.id, tom)).toMatchObject({
        account: { link: `/account/accounts/${brightside.id}` },
      });
    });
  });

  it("refuses a name in place of an id, for the model to correct", async () => {
    for (const id of ["Kenji Watanabe", ""]) {
      expect(await ask(id)).toMatchObject({
        status: 200,
        refusal: { reason: "invalid_input" },
      });
    }
  });

  it("answers 403 to a User who may not use Worker's Tools", async () => {
    expect(await ask(kenji.id, { grants: {} })).toEqual({ status: 403 });
  });

  describe("a Worker with long names everywhere", () => {
    // As long as a name plausibly gets.
    const long = (start: string) => start.padEnd(80, " Featherstonehaugh");
    const id = newId();

    beforeAll(async () => {
      const account = newId();
      await owner
        .insertInto("accountCopies")
        .values({
          id: account,
          name: long("Wolfeschlegelsteinhausenbergerdorff Homes"),
          country: "GB",
          archived: false,
          version: 1,
        })
        .execute();
      const { payGroupId } = await addPayGroup(null, {
        legalName: long("Wolfeschlegelsteinhausenbergerdorff Employment"),
        name: long("Four-weekly"),
      });
      const template = await owner
        .selectFrom("workers")
        .selectAll()
        .where("id", "=", kenji.id)
        .executeTakeFirstOrThrow();
      await owner
        .insertInto("workers")
        .values({
          ...template,
          id,
          name: long("Zzz"),
          role: long("Senior assistant deputy"),
          location: long("Llanfairpwllgwyngyll"),
          email: `${"long".repeat(20)}@get.test`,
          accountId: account,
          payGroupId,
        })
        .execute();
    });

    it("is under 16 KB, with 26-character ids and every field filled", async () => {
      const worker = await get(id);
      expect(worker).toMatchObject({
        id: expect.stringMatching(/^.{26}$/),
        name: expect.stringMatching(/^.{80}$/),
        account: { name: expect.stringMatching(/^.{80}$/) },
        payGroup: {
          name: expect.stringMatching(/^.{80}$/),
          legalEntity: { name: expect.stringMatching(/^.{80}$/) },
        },
        employerOfRecord: { name: expect.stringMatching(/^.{80}$/) },
        leavingDate: "2027-03-31",
      });
      expect(worker.bytes).toBeLessThan(resultLimitBytes);
    });
  });
});
