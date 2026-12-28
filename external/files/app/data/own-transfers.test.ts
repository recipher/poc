// @vitest-environment node
// What reaches an outsider: everything a Counterparty's people, and those who
// aren't, are answered by Files' data, whether or not a page shows it.
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { TransferStatus } from "../lib/transfers.ts";
import { available, end } from "../test/checked.ts";
import {
  asked as askedFor,
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
  oliver,
  ownGrants,
  person,
  sendRequest,
  sent,
  teamId,
  testUser,
} from "../test/data.ts";
import { declared, testStorage } from "../test/storage.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const staff = filesDataOf(db, storage);

const acme = legalEntityId("Acme Construction Ltd");
const about = (name: string) => ({
  legalEntityId: acme,
  counterparty: counterparty(name),
});
const from = (name: string, legalEntity: string | null = acme) => ({
  from: counterparty(name),
  legalEntityId: legalEntity,
});

/** Files as one of a Counterparty's own people. */
const as = (who: string, grants: Grants) =>
  filesDataOf(db, storage, { user: person(who), grants });

const worker = () => as("Oliver", ownGrants("Oliver Bennett"));
const payrollManager = () => as("Paula", ownGrants("Acme Construction"));
const member = () => as("Pat", ownGrants("Northgate Payroll Services"));
/** As the model has an Account Owner, who views their Workers. */
const accountOwner = () =>
  as("Priya", {
    ...ownGrants("Acme Construction"),
    [`worker:${oliver.counterparty.id}`]: ["can_view", "can_edit"],
  });
const workforceManager = () =>
  as("Wendy", {
    [`account:${counterparty("Acme Construction").id}`]: ["can_view"],
    [`worker:${oliver.counterparty.id}`]: ["can_view", "can_edit"],
  });
const leaver = () => as("Oliver", {});

type Files = ReturnType<typeof as>;

const both = async (files: Files) => ({
  forYou: (await files.listOwnTransfers("out")).transfers,
  youSent: (await files.listOwnTransfers("in")).transfers,
});
const titles = async (files: Files) => {
  const { forYou, youSent } = await both(files);
  return {
    forYou: forYou.map(({ title }) => title),
    youSent: youSent.map(({ title }) => title),
  };
};
const nothing = { forYou: [], youSent: [] };

/** Everything an outsider can ask Files for, as text. */
async function everything(files: Files, id: string) {
  return JSON.stringify([
    await files.listOwnCounterparties(),
    await both(files),
    await files.listToUsChoices(),
    await files.listOwnFileRequests(),
    await files.readOwnFileRequest(id),
    await files.readFileRequest(id),
    await files.listEverything({ words: "secret" }),
    await files.listEverything(),
    await files.readToDo(),
    await Promise.all(
      ["Oliver Bennett", "Acme Construction", "Northgate Payroll Services"].map(
        (name) => files.readCounterparty(counterparty(name)),
      ),
    ),
    await files.readTransfer(id),
    await files.listLegalEntities(),
    await files.listCounterparties(acme),
    await files.listOperationsTeams(),
    await files.listWithoutLegalEntity(),
  ]);
}

const wanted = {
  title: "Secret request",
  kinds: ["payslip" as const],
  dueOn: null,
};

/** Asks the Counterparty `name` for files, as our staff: the request's id. */
const requestOf = (name: string) =>
  askedFor(staff, { ...about(name), ...wanted });

/** Checks that someone can neither upload nor send an answer to one. */
async function answersNothing(files: Files, fileRequestId: string) {
  const no = { ok: false, failure: "notOnSide" };
  const file = { name: "a.pdf", ...declared("a") };
  expect(await files.signUpload({ fileRequestId, file })).toEqual(no);
  expect(
    await files.send({
      fileRequestId,
      title: "Answer",
      message: "",
      files: [{ name: "a.pdf", kind: "payslip", receipt: "none" }],
    }),
  ).toEqual(no);
}

/** Moves a Transfer to `status`, as the ticket that ends it so will. */
const move = (id: string, status: TransferStatus) =>
  db.updateTable("transfers").set({ status }).where("id", "=", id).execute();

beforeEach(async () => {
  // Each test's Transfers alone. None is ever deleted, so they go to nobody.
  await db.updateTable("transfers").set({ counterpartyId: "nobody" }).execute();
  await db
    .updateTable("fileRequests")
    .set({ counterpartyId: "nobody" })
    .execute();
});

describe("each Counterparty's people", () => {
  it.each([
    ["Worker", "Oliver Bennett", worker],
    ["Payroll manager", "Acme Construction", payrollManager],
    ["Account Owner", "Acme Construction", accountOwner],
    ["Payroll provider member", "Northgate Payroll Services", member],
  ])("see their own side's alone: a %s", async (_kind, name, asked) => {
    for (const each of [
      "Oliver Bennett",
      "Acme Construction",
      "Northgate Payroll Services",
    ]) {
      await available(db, storage, {
        recipient: about(each),
        title: `To ${each}`,
      });
      await sent(as("Colleague", ownGrants(each)), {
        recipient: from(each),
        title: `From ${each}`,
      });
    }

    // Including what a colleague sent, and what came before they joined.
    expect(await titles(asked())).toEqual({
      forYou: [`To ${name}`],
      youSent: [`From ${name}`],
    });
  });

  it("see what is theirs as an Administrator too, and no more", async () => {
    await available(db, storage, { title: "To Oliver" });
    await available(db, storage, {
      recipient: about("Acme Construction"),
      title: "To Acme",
    });
    const own = ownGrants("Oliver Bennett");
    const administrator = as(
      "Oliver",
      new Proxy(administratorGrants(), {
        ownKeys: () => Object.keys(own),
        getOwnPropertyDescriptor: () => ({
          enumerable: true,
          configurable: true,
        }),
        get: (grants, object) =>
          own[object as string] ?? Reflect.get(grants, object),
      }),
    );

    expect(await titles(administrator)).toEqual({
      forYou: ["To Oliver"],
      youSent: [],
    });
  });

  it("see several Counterparties' together, each saying whose", async () => {
    await available(db, storage, { title: "To Oliver" });
    await available(db, storage, {
      recipient: about("Acme Construction"),
      title: "To Acme",
    });
    const files = as("Priya", ownGrants("Oliver Bennett", "Acme Construction"));

    const { transfers } = await files.listOwnTransfers("out");

    expect(
      transfers.map(({ title, counterparty }) => [title, counterparty.name]),
    ).toEqual([
      ["To Acme", "Acme Construction"],
      ["To Oliver", "Oliver Bennett"],
    ]);
  });
});

describe("nothing at all is told", () => {
  it.each([
    ["a Workforce manager", workforceManager],
    ["someone who has left", leaver],
    ["an Administrator, of what's a Counterparty's own", administrator],
  ])("to %s", async (_who, asked) => {
    await available(db, storage, { title: "Secret to Oliver" });
    await available(db, storage, {
      recipient: about("Acme Construction"),
      title: "Secret to Acme",
    });
    const request = await requestOf("Oliver Bennett");

    const files = asked();
    expect(await files.listOwnCounterparties()).toEqual([]);
    expect(await both(files)).toEqual(nothing);
    expect(await files.listToUsChoices()).toEqual([]);
    expect((await files.listOwnFileRequests()).fileRequests).toEqual([]);
    expect(await files.readOwnFileRequest(request)).toBeUndefined();
  });

  function administrator() {
    return as("Alice", administratorGrants());
  }

  it("to an Account's people of its Workers' Transfers", async () => {
    const { id, files } = await available(db, storage, {
      title: "Secret payslip",
      message: "Secret message",
      holding: { "secret.pdf": "payslip" },
    });
    const fromOliver = await sent(worker(), {
      recipient: from("Oliver Bennett"),
      title: "Secret passport",
      holding: { "secret-passport.pdf": "identity_document" },
    });
    const request = await requestOf("Oliver Bennett");

    for (const asked of [accountOwner(), payrollManager()]) {
      for (const each of [id, fromOliver, request]) {
        const told = await everything(asked, each);
        expect(told).not.toMatch(/secret/i);
        expect(told).not.toContain(each);
      }
      expect(
        await asked.download(
          { fileId: files["secret.pdf"]!, side: "counterparty" },
          { networkAddress: null, browser: null },
        ),
      ).toEqual({ ok: false, failure: "notPermitted" });
      await answersNothing(asked, request);
    }
    expect(refused).toHaveBeenCalled();
  });

  const refused = vi.fn();
  beforeEach(() => {
    refused.mockClear();
    vi.spyOn(console, "info").mockImplementation(refused);
  });

  it("to someone who has left, their own sending included, though FGA's cached list still has them", async () => {
    const id = await sent(worker(), {
      recipient: from("Oliver Bennett"),
      title: "Secret, from Oliver",
    });
    const received = await available(db, storage, { title: "Secret, to him" });
    const request = await requestOf("Oliver Bennett");
    // As the list was cached before they left, and FGA's own reads lag.
    const asker = {
      ...fakeAsker({}, { stale: ownGrants("Oliver Bennett") }),
      listHeld: async (type: string) =>
        type === "worker" ? [oliver.counterparty.id] : [],
    };
    const files = filesDataOf(db, storage, { user: person("Oliver"), asker });

    expect(await everything(files, id)).not.toMatch(/secret/i);
    expect(
      await files.download(
        { fileId: received.files["payslip.pdf"]!, side: "counterparty" },
        { networkAddress: null, browser: null },
      ),
    ).toEqual({ ok: false, failure: "notPermitted" });
    expect(await files.send(await sendRequest(staff))).toEqual({
      ok: false,
      failure: "notPermitted",
    });
    expect(
      await files.send({
        ...from("Oliver Bennett"),
        title: "Again",
        message: "",
        files: [{ name: "a.pdf", kind: "other", receipt: "none" }],
      }),
    ).toEqual({ ok: false, failure: "notOnSide" });
    expect(await everything(files, request)).not.toMatch(/secret/i);
    await answersNothing(files, request);
  });

  it("when FGA doesn't answer, which is never a no", async () => {
    const files = filesDataOf(db, storage, { unavailable: true });

    await expect(files.listOwnCounterparties()).rejects.toThrow(FgaUnavailable);
    await expect(files.listOwnTransfers("in")).rejects.toThrow(FgaUnavailable);
    await expect(files.listToUsChoices()).rejects.toThrow(FgaUnavailable);
    await expect(files.listOwnFileRequests()).rejects.toThrow(FgaUnavailable);
    await expect(files.listEverything()).rejects.toThrow(FgaUnavailable);
  });
});

describe("our staff's own data", () => {
  it.each([
    ["a Worker", worker],
    ["a Payroll manager", payrollManager],
    ["an Account Owner", accountOwner],
    ["a Payroll provider member", member],
    ["a Workforce manager", workforceManager],
    ["someone who has left", leaver],
  ])("is never %s's", async (_who, asked) => {
    const files = asked();
    const { id } = await available(db, storage);
    const file = { name: "a.pdf", ...declared("a") };
    // Asked of each of them, so none is kept from it by being someone else's.
    const requests = [
      await requestOf("Oliver Bennett"),
      await requestOf("Acme Construction"),
      await requestOf("Northgate Payroll Services"),
    ];

    expect(await files.isStaff()).toBe(false);
    expect(await files.listEverything()).toMatchObject({
      entries: [],
      found: 0,
      options: { types: [], who: [], legalEntities: [], statuses: [] },
    });
    expect(await files.readTransfer(id)).toBeUndefined();
    expect(await files.listLegalEntities()).toEqual([]);
    expect(await files.listCounterparties(acme)).toEqual([]);
    expect(await files.listOperationsTeams()).toEqual([]);
    expect(await files.listWithoutLegalEntity()).toEqual([]);
    const no = { ok: false, failure: "notPermitted" };
    expect(await files.review({ ...oliver, fileNames: [] })).toEqual(no);
    expect(await files.signUpload({ ...oliver, file })).toEqual(no);
    expect(await files.send(await sendRequest(staff))).toEqual(no);
    expect(await files.giveTeam(id, teamId("UK Payroll Team"))).toEqual(no);
    expect(
      await files.readCounterparty(counterparty("Oliver Bennett")),
    ).toBeUndefined();
    expect(await files.askForFiles({ ...oliver, ...wanted })).toEqual(no);
    for (const request of requests) {
      expect(await files.readFileRequest(request)).toBeUndefined();
      expect(await files.editFileRequest(request, wanted)).toEqual(no);
      expect(await files.closeFileRequest(request, "completed")).toEqual(no);
      expect(await files.closeFileRequest(request, "cancelled")).toEqual(no);
    }
    expect(
      await files.recall(id, {
        side: "operations_team",
        reason: "wrong_file",
        note: "",
      }),
    ).toEqual(no);
    expect(await files.eraseTransfer(id, "Why")).toEqual(no);
    for (const request of requests) {
      expect(await files.eraseFileRequestTitle(request, "Why")).toEqual(no);
    }
    expect(await files.isAdministrator()).toBe(false);
    expect(await files.findPeople(testUser.email)).toEqual(no);
    expect(await files.personDownloads({ personId: testUser.id })).toEqual(no);
  });
});

describe("one of ours", () => {
  it.each<TransferStatus>(["checking", "refused", "recalled", "erased"])(
    "is never told of when it's %s without having been Available",
    async (status) => {
      const id = await sent(staff, { title: "Secret" });
      await move(id, status);

      expect(await both(worker())).toEqual(nothing);
      expect(await everything(worker(), id)).not.toContain(id);
    },
  );

  it("is never told of when the scanner has it Refused", async () => {
    const id = await sent(staff, { title: "Secret" });
    await end(db, storage, id, "THREATS_FOUND", "payslip.pdf");

    expect(await everything(worker(), id)).not.toMatch(/secret|eicar/i);
  });

  it("comes from the team, never from any of our people", async () => {
    const { id, files } = await available(db, storage, {
      title: "November pay",
      message: "Yours",
    });
    await staff.download(
      { fileId: files["payslip.pdf"]!, side: "operations_team" },
      { networkAddress: "203.0.113.7", browser: "Ours" },
    );

    const { forYou } = await both(worker());

    expect(forYou).toMatchObject([
      {
        id,
        title: "November pay",
        message: "Yours",
        operationsTeam: "UK Payroll Team",
        legalEntity: "Acme Construction Ltd",
        sentBy: null,
        collected: false,
        downloadable: true,
        downloads: [],
        files: [{ name: "payslip.pdf", collectedAt: null }],
        moves: [{ status: "available", at: expect.any(Date) as Date }],
      },
    ]);
    const told = await everything(worker(), id);
    for (const ours of [
      testUser.id,
      testUser.name,
      testUser.email,
      "203.0.113.7",
    ]) {
      expect(told).not.toContain(ours);
    }
  });

  it("shows their own people's Downloads by name, without where from", async () => {
    const { id, files } = await available(db, storage);
    const link = await worker().download(
      { fileId: files["payslip.pdf"]!, side: "counterparty" },
      { networkAddress: "203.0.113.9", browser: "Theirs" },
    );

    expect(link.ok).toBe(true);
    const { forYou } = await both(worker());
    expect(forYou[0]).toMatchObject({
      collected: true,
      downloads: [{ fileId: files["payslip.pdf"], by: "Oliver" }],
      files: [{ collectedAt: expect.any(Date) as Date }],
    });
    expect(await everything(worker(), id)).not.toContain("203.0.113.9");
  });

  it.each<TransferStatus>(["recalled", "erased"])(
    "keeps only its File kinds once it's %s",
    async (status) => {
      const { id } = await available(db, storage, {
        title: "Secret title",
        message: "Secret message",
        holding: { "secret.pdf": "payslip" },
      });
      await move(id, status);

      const { forYou } = await both(worker());

      expect(forYou).toMatchObject([
        {
          id,
          status,
          title: null,
          message: null,
          legalEntity: null,
          downloadable: false,
          files: [{ kind: "payslip", name: null, size: null }],
        },
      ]);
      expect(await everything(worker(), id)).not.toMatch(/secret/i);
    },
  );
});

describe("what they're asked for", () => {
  it.each([
    ["Worker", "Oliver Bennett", worker],
    ["Payroll manager", "Acme Construction", payrollManager],
    ["Account Owner", "Acme Construction", accountOwner],
    ["Payroll provider member", "Northgate Payroll Services", member],
  ])("is their own side's alone: a %s", async (_kind, name, asked) => {
    const requests = new Map<string, string>();
    for (const each of [
      "Oliver Bennett",
      "Acme Construction",
      "Northgate Payroll Services",
    ]) {
      requests.set(each, await requestOf(each));
    }

    const files = asked();
    const { fileRequests } = await files.listOwnFileRequests();
    expect(fileRequests).toMatchObject([
      { id: requests.get(name), counterparty: { name } },
    ]);
    for (const [each, id] of requests) {
      if (each === name) {
        expect(await files.readOwnFileRequest(id)).toMatchObject({ id });
      } else {
        expect(await files.readOwnFileRequest(id)).toBeUndefined();
        await answersNothing(files, id);
      }
    }
  });

  it("comes from the team, never from any of our people", async () => {
    const id = await requestOf("Oliver Bennett");

    const told = await everything(worker(), id);

    expect(told).toContain("Secret request");
    expect(told).toContain("UK Payroll Team");
    for (const ours of [testUser.id, testUser.name, testUser.email]) {
      expect(told).not.toContain(ours);
    }
  });

  it("goes once it's Completed or Cancelled", async () => {
    for (const closeAs of ["completed", "cancelled"] as const) {
      const id = await requestOf("Oliver Bennett");
      await staff.closeFileRequest(id, closeAs);

      expect(await everything(worker(), id)).not.toMatch(/secret/i);
    }
  });
});

describe("what they sent us", () => {
  it("shows its status from the start, and who of theirs sent it", async () => {
    const id = await sent(worker(), {
      recipient: from("Oliver Bennett"),
      title: "My passport",
    });

    expect((await both(worker())).youSent).toMatchObject([
      { id, status: "checking", sentBy: "Oliver", downloadable: false },
    ]);
  });

  it("says which file was Refused and why", async () => {
    const id = await sent(worker(), {
      recipient: from("Oliver Bennett"),
      holding: { "good.pdf": "payslip", "bad.pdf": "other" },
    });
    await end(db, storage, id, "THREATS_FOUND", "bad.pdf");

    expect((await both(worker())).youSent).toMatchObject([
      {
        status: "refused",
        files: [
          { name: "good.pdf", refusal: null },
          { name: "bad.pdf", refusal: "infected" },
        ],
        moves: [{ status: "refused" }],
      },
    ]);
  });

  it("says only that the team Collected it, and when first", async () => {
    const { id, files } = await available(db, storage, {
      as: worker(),
      recipient: from("Oliver Bennett"),
    });
    await staff.download(
      { fileId: files["payslip.pdf"]!, side: "operations_team" },
      { networkAddress: null, browser: null },
    );

    const { youSent } = await both(worker());
    expect(youSent).toMatchObject([
      {
        collected: true,
        downloads: [],
        files: [{ collectedAt: expect.any(Date) as Date }],
      },
    ]);
    expect(await everything(worker(), id)).not.toContain(testUser.name);
  });
});

describe("our staff, of what was sent to them", () => {
  const send = () =>
    sent(worker(), { recipient: from("Oliver Bennett"), title: "Passport" });
  const administrator = filesDataOf(db, storage, {
    grants: administratorGrants(),
  });
  const listed = async (files: Files) =>
    (await files.listEverything()).entries.map(({ id }) => id);

  it("never learn of one that's Checking, but an Administrator does", async () => {
    const id = await send();

    expect(await staff.readTransfer(id)).toBeUndefined();
    expect(await listed(staff)).not.toContain(id);
    expect(await administrator.readTransfer(id)).toMatchObject({ id });
    expect(await listed(administrator)).toContain(id);
  });

  it("see it once it's Available, and one that was Refused", async () => {
    const good = await send();
    await end(db, storage, good, "NO_THREATS_FOUND", "payslip.pdf");
    const bad = await send();
    await end(db, storage, bad, "THREATS_FOUND", "payslip.pdf");

    expect(await listed(staff)).toEqual(expect.arrayContaining([good, bad]));
    expect(await staff.readTransfer(good)).toMatchObject({
      direction: "in",
      sentBy: { name: "Oliver" },
      downloadable: true,
    });
    expect(await staff.readTransfer(bad)).toMatchObject({ status: "refused" });
  });
});

describe("someone on both sides", () => {
  const user = { id: "auth0|both", name: "Both", email: "both@example.com" };
  const files = () =>
    filesDataOf(db, storage, {
      user,
      grants: {
        ...memberGrants("UK Payroll Team"),
        ...ownGrants("Oliver Bennett"),
      },
    });

  it("does each thing as one, which the record says", async () => {
    const mine = await available(db, storage, {
      as: files(),
      recipient: from("Oliver Bennett"),
    });
    const ours = await available(db, storage, { as: files() });
    const fileId = ours.files["payslip.pdf"]!;
    const from_ = { networkAddress: null, browser: null };

    await files().download({ fileId, side: "counterparty" }, from_);
    await files().download({ fileId, side: "operations_team" }, from_);

    expect(await files().readTransfer(mine.id)).toMatchObject({
      direction: "in",
      sentBy: user,
      changes: [{}, { after: { direction: "in" } }],
    });
    expect(await files().readTransfer(ours.id)).toMatchObject({
      direction: "out",
      downloads: [{ side: "operations_team" }, { side: "counterparty" }],
    });
    const { forYou, youSent } = await both(files());
    // As the Counterparty, they see their Download as one, and no name of
    // ours, their own included.
    expect(forYou).toMatchObject([
      { id: ours.id, sentBy: null, downloads: [{ by: "Both" }] },
    ]);
    expect(youSent).toMatchObject([{ id: mine.id }]);
  });
});

describe("a page of them", () => {
  it("holds ten, newest first, and the last for one past the end", async () => {
    for (let i = 1; i <= 11; i++) {
      await sent(worker(), {
        recipient: from("Oliver Bennett"),
        title: `No. ${i}`,
      });
    }

    const first = await worker().listOwnTransfers("in");
    expect(first).toMatchObject({ page: 1, pages: 2 });
    expect(first.transfers.map(({ title }) => title)).toEqual(
      Array.from({ length: 10 }, (_, i) => `No. ${11 - i}`),
    );
    expect(await worker().listOwnTransfers("in", 9)).toMatchObject({
      page: 2,
      transfers: [{ title: "No. 1" }],
    });
  });
});
