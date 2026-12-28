// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { type AskRequest, isOverdue } from "../lib/file-requests.ts";
import type { TransferStatus } from "../lib/transfers.ts";
import { available, end } from "../test/checked.ts";
import {
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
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
const member = filesDataOf(db, storage);
const administrator = filesDataOf(db, storage, {
  user: person("Alice"),
  grants: administratorGrants(),
});
const portugal = filesDataOf(db, storage, {
  grants: memberGrants("Portugal Payroll Team"),
});
const own = (name: string) =>
  filesDataOf(db, storage, { user: person("Sam"), grants: ownGrants(name) });

const acme = legalEntityId("Acme Construction Ltd");
const wanted = {
  title: "November hours",
  kinds: ["payroll_input"],
  dueOn: null,
} satisfies Partial<AskRequest>;
const of = (name: string, legalEntity = acme): AskRequest => ({
  legalEntityId: legalEntity,
  counterparty: counterparty(name),
  ...wanted,
});

const refusal = (failure: string) => ({ ok: false, failure });
const done = { ok: true, value: undefined };

beforeEach(async () => {
  // Each test's alone: the seed's, and the last test's, are nobody's.
  await db
    .updateTable("fileRequests")
    .set({
      counterpartyId: "nobody",
      status: "cancelled",
      closedAt: new Date(),
    })
    .execute();
  await db.updateTable("transfers").set({ counterpartyId: "nobody" }).execute();
});

describe("asking for files", () => {
  it("makes an Open File request its team sees, with who asked", async () => {
    const id = await asked(member, {
      ...of("Acme Construction"),
      dueOn: "2099-01-31",
    });

    const seen = {
      id,
      status: "open",
      overdue: false,
      answer: null,
      title: "November hours",
      kinds: ["payroll_input"],
      dueOn: "2099-01-31",
      counterparty: { type: "account", name: "Acme Construction" },
      legalEntity: { id: acme, name: "Acme Construction Ltd" },
      operationsTeam: { name: "UK Payroll Team" },
      askedBy: testUser,
    };
    expect(await member.readFileRequest(id)).toMatchObject({
      ...seen,
      asks: true,
      answers: [],
      changes: [{ kind: "added", by: testUser }],
    });
    expect((await member.listFileRequests()).fileRequests).toContainEqual(
      expect.objectContaining({ id, status: "open" }),
    );
  });

  it("is seen by an Administrator who isn't a member, but by no other team", async () => {
    const id = await asked(member, of("Acme Construction"));

    expect(await administrator.readFileRequest(id)).toMatchObject({
      title: "November hours",
      asks: false,
    });
    expect(await portugal.readFileRequest(id)).toBeUndefined();
    expect(
      (await portugal.listFileRequests()).fileRequests.map(({ id }) => id),
    ).not.toContain(id);
    expect(await member.readFileRequest("nothing")).toBeUndefined();
  });

  it("goes with whichever team operates its Legal Entity now", async () => {
    const legalEntity = legalEntityId("Recipher Ltd");
    const id = await asked(member, of("Callum Reid", legalEntity));
    await db
      .updateTable("legalEntityCopies")
      .set({ operationsTeamId: teamId("Portugal Payroll Team") })
      .where("id", "=", legalEntity)
      .execute();

    expect(await member.readFileRequest(id)).toBeUndefined();
    expect(await portugal.readFileRequest(id)).toMatchObject({ asks: true });
    await db
      .updateTable("legalEntityCopies")
      .set({ operationsTeamId: teamId("UK Payroll Team") })
      .where("id", "=", legalEntity)
      .execute();
  });

  it("is a member's alone, not an Administrator's", async () => {
    for (const files of [administrator, portugal]) {
      expect(await files.askForFiles(of("Acme Construction"))).toEqual(
        refusal("notPermitted"),
      );
    }
  });

  it("asks a Payroll provider with no Overseas basis, but not one with no members", async () => {
    const liffey = counterparty("Liffey Payroll Bureau");
    await db
      .updateTable("payrollProviderCopies")
      .set({ overseasBasisCountry: null, overseasBasisReviewDate: null })
      .where("id", "=", liffey.id)
      .execute();
    const entity = await db
      .selectFrom("legalEntityCopies")
      .select(["id", "operationsTeamId"])
      .where("payrollProviderId", "=", liffey.id)
      .executeTakeFirstOrThrow();
    const team = await db
      .selectFrom("operationsTeamCopies")
      .select("name")
      .where("id", "=", entity.operationsTeamId)
      .executeTakeFirstOrThrow();
    const request = of("Liffey Payroll Bureau", entity.id);
    const asking = (openers?: Record<string, string[]>) =>
      filesDataOf(db, storage, {
        grants: memberGrants(team.name),
        openers,
      }).askForFiles(request);

    expect(await asking()).toMatchObject({ ok: true });
    expect(await asking({ [`payroll_provider:${liffey.id}`]: [] })).toEqual(
      refusal("nobodyToOpen"),
    );
  });

  it("refuses anyone Archived or not Connected, and a due date gone by", async () => {
    expect(await member.askForFiles(of("Lohnwerk GmbH"))).toEqual(
      refusal("notConnected"),
    );
    expect(
      await member.askForFiles({
        ...of("Acme Construction"),
        dueOn: "2020-01-31",
      }),
    ).toEqual(refusal("duePast"));
    await archive("workerCopies", "Oliver Bennett", true);
    expect(await member.askForFiles(of("Oliver Bennett"))).toEqual(
      refusal("counterpartyArchived"),
    );
    await archive("workerCopies", "Oliver Bennett", false);
  });

  it("asks someone with no Legal Entity as a team, whose answers it gets", async () => {
    const id = await asked(member, {
      operationsTeamId: teamId("UK Payroll Team"),
      counterparty: counterparty("Hannah Price"),
      ...wanted,
    });

    const answer = await sent(own("Hannah Price"), {
      recipient: { fileRequestId: id },
    });
    await end(db, storage, answer, "NO_THREATS_FOUND", "payslip.pdf");

    expect(await member.readTransfer(answer)).toMatchObject({
      legalEntity: null,
      operationsTeam: { name: "UK Payroll Team" },
    });
  });
});

const archive = (
  table: "workerCopies" | "payrollProviderCopies" | "accountCopies",
  name: string,
  archived: boolean,
) =>
  db
    .updateTable(table)
    .set({ archived })
    .where("id", "=", counterparty(name).id)
    .execute();

describe("changing an Open one", () => {
  it("corrects it, completes it or cancels it, each as a Change", async () => {
    const first = await asked(member, of("Acme Construction"));
    const second = await asked(member, of("Acme Construction"));

    expect(
      await member.editFileRequest(first, {
        title: "December hours",
        kinds: ["payroll_input", "other"],
        dueOn: "2099-01-31",
      }),
    ).toEqual(done);
    expect(await member.closeFileRequest(first, "completed")).toEqual(done);
    expect(await member.closeFileRequest(second, "cancelled")).toEqual(done);

    expect(await member.readFileRequest(first)).toMatchObject({
      status: "completed",
      title: "December hours",
      changes: [
        { by: testUser, after: { status: "completed" } },
        {
          by: testUser,
          before: { title: "November hours", dueOn: null },
          after: {
            title: "December hours",
            kinds: ["payroll_input", "other"],
            dueOn: "2099-01-31",
          },
        },
        { kind: "added" },
      ],
    });
    expect(await member.readFileRequest(second)).toMatchObject({
      status: "cancelled",
    });
  });

  it("makes no Change of an edit that changes nothing", async () => {
    const id = await asked(member, of("Acme Construction"));

    expect(await member.editFileRequest(id, wanted)).toEqual(done);

    expect((await member.readFileRequest(id))!.changes).toHaveLength(1);
  });

  it("is refused once it's closed", async () => {
    const id = await asked(member, of("Acme Construction"));
    await member.closeFileRequest(id, "cancelled");

    const closed = refusal("closed");
    expect(await member.editFileRequest(id, wanted)).toEqual(closed);
    expect(await member.closeFileRequest(id, "completed")).toEqual(closed);
  });

  it("is refused an Administrator who isn't a member", async () => {
    const id = await asked(member, of("Acme Construction"));

    const no = refusal("notPermitted");
    for (const files of [administrator, portugal]) {
      expect(await files.editFileRequest(id, wanted)).toEqual(no);
      expect(await files.closeFileRequest(id, "completed")).toEqual(no);
      expect(await files.closeFileRequest(id, "cancelled")).toEqual(no);
    }
    expect((await member.readFileRequest(id))!.changes).toHaveLength(1);
  });

  it("corrects an overdue one without moving its date, but not to one gone by", async () => {
    const id = await asked(member, of("Acme Construction"));
    await due(id, "2020-01-31");

    expect(
      await member.editFileRequest(id, {
        ...wanted,
        title: "Hours",
        dueOn: "2020-01-31",
      }),
    ).toEqual(done);
    expect(
      await member.editFileRequest(id, { ...wanted, dueOn: "2020-02-01" }),
    ).toEqual(refusal("duePast"));
  });
});

const due = (id: string, dueOn: string) =>
  db.updateTable("fileRequests").set({ dueOn }).where("id", "=", id).execute();

describe("overdue", () => {
  it("is Open past the end of its due date in UK time", () => {
    const open = { status: "open", dueOn: "2026-07-01" } as const;
    // Midnight in London is 23:00 UTC in summer.
    expect(isOverdue(open, new Date("2026-07-01T22:59:00Z"))).toBe(false);
    expect(isOverdue(open, new Date("2026-07-01T23:01:00Z"))).toBe(true);
    expect(
      isOverdue({ ...open, status: "completed" }, new Date("2027-01-01")),
    ).toBe(false);
    expect(isOverdue({ ...open, dueOn: null })).toBe(false);
  });

  it("is said to both sides", async () => {
    const id = await asked(member, of("Acme Construction"));
    await due(id, "2020-01-31");

    expect(await member.readFileRequest(id)).toMatchObject({ overdue: true });
    expect(await own("Acme Construction").readOwnFileRequest(id)).toMatchObject(
      { overdue: true },
    );
  });
});

describe("answering one", () => {
  const answering = (id: string, title = "Hours") => ({
    recipient: { fileRequestId: id },
    title,
  });

  it("takes everything it's between from the request, more than once, and leaves it Open", async () => {
    const id = await asked(member, of("Oliver Bennett"));
    const oliver = own("Oliver Bennett");

    const first = await available(db, storage, {
      as: oliver,
      ...answering(id, "Hours"),
    });
    const second = await available(db, storage, {
      as: oliver,
      ...answering(id, "What I missed"),
    });

    expect(await member.readTransfer(first.id)).toMatchObject({
      direction: "in",
      counterparty: { name: "Oliver Bennett" },
      legalEntity: { id: acme },
      fileRequest: { id, title: "November hours" },
    });
    expect(await member.readFileRequest(id)).toMatchObject({
      status: "open",
      answer: "answered",
      answers: [
        { id: second.id, title: "What I missed", kinds: ["payslip"] },
        { id: first.id, title: "Hours", counts: true },
      ],
      changes: [{ kind: "added" }],
    });
  });

  it.each<TransferStatus>(["refused", "recalled", "erased"])(
    "doesn't count one that's %s",
    async (status) => {
      const id = await asked(member, of("Oliver Bennett"));
      const answer = await available(db, storage, {
        as: own("Oliver Bennett"),
        ...answering(id, "Secret"),
      });
      await db
        .updateTable("transfers")
        .set({ status })
        .where("id", "=", answer.id)
        .execute();

      const state = status === "refused" ? "refused" : null;
      const read = await member.readFileRequest(id);
      expect(read).toMatchObject({
        answer: state,
        answers: [{ counts: false }],
      });
      // What a recall hides is hidden here too.
      expect(read!.answers[0]!.title).toBe(
        status === "refused" ? "Secret" : null,
      );
      expect(await own("Oliver Bennett").readOwnFileRequest(id)).toMatchObject({
        answer: state,
      });
    },
  );

  it.each<TransferStatus>(["available", "expired"])(
    "counts one that's %s",
    async (status) => {
      const id = await asked(member, of("Oliver Bennett"));
      const answer = await available(db, storage, {
        as: own("Oliver Bennett"),
        ...answering(id),
      });
      await db
        .updateTable("transfers")
        .set({ status })
        .where("id", "=", answer.id)
        .execute();

      expect(await member.readFileRequest(id)).toMatchObject({
        answer: "answered",
      });
    },
  );

  it("isn't known to its team while it's Checking", async () => {
    const id = await asked(member, of("Oliver Bennett"));
    await sent(own("Oliver Bennett"), answering(id));

    expect(await member.readFileRequest(id)).toMatchObject({
      answer: null,
      answers: [],
    });
    const listed = await member.listFileRequests();
    expect(listed.fileRequests.find((each) => each.id === id)).toMatchObject({
      answer: null,
    });
    expect(await administrator.readFileRequest(id)).toMatchObject({
      answers: [{ status: "checking" }],
    });
    expect(await own("Oliver Bennett").readOwnFileRequest(id)).toMatchObject({
      answer: "answered",
    });
  });

  it("is allowed an Archived Counterparty, and about an Archived Legal Entity", async () => {
    const id = await asked(member, of("Oliver Bennett"));
    await archive("workerCopies", "Oliver Bennett", true);
    await setLegalEntity({ archived: true });

    const files = own("Oliver Bennett");
    expect(await files.readOwnFileRequest(id)).toMatchObject({ id });
    expect(
      await files.send(await sendRequest(files, answering(id))),
    ).toMatchObject({ ok: true });
    // But nothing it wasn't asked for.
    expect(
      await files.signUpload({
        from: counterparty("Oliver Bennett"),
        legalEntityId: acme,
        file: { name: "a.pdf", ...declared("a") },
      }),
    ).toEqual(refusal("legalEntityArchived"));

    await archive("workerCopies", "Oliver Bennett", false);
    await setLegalEntity({ archived: false });
  });

  it("is allowed a Payroll provider that no longer runs its payroll", async () => {
    const provider = counterparty("Northgate Payroll Services");
    const before = await db
      .selectFrom("legalEntityCopies")
      .select("payrollProviderId")
      .where("id", "=", acme)
      .executeTakeFirstOrThrow();
    await setLegalEntity({ payrollProviderId: provider.id });
    const id = await asked(member, of("Northgate Payroll Services"));
    await setLegalEntity({ payrollProviderId: null });
    await db
      .updateTable("payGroupCopies")
      .set({ payrollProviderId: null })
      .where("legalEntityId", "=", acme)
      .execute();

    const files = own("Northgate Payroll Services");
    expect(
      await files.send(await sendRequest(files, answering(id))),
    ).toMatchObject({ ok: true });
    expect(
      await files.signUpload({
        from: provider,
        legalEntityId: acme,
        file: { name: "a.pdf", ...declared("a") },
      }),
    ).toEqual(refusal("senderNotConnected"));
    await setLegalEntity(before);
  });

  it("is refused once it's closed, even with its files already uploaded", async () => {
    const id = await asked(member, of("Oliver Bennett"));
    const files = own("Oliver Bennett");
    const uploaded = await sendRequest(files, answering(id));
    await member.closeFileRequest(id, "completed");

    expect(await files.send(uploaded)).toEqual(refusal("requestClosed"));
    expect(await files.readOwnFileRequest(id)).toBeUndefined();
    expect((await files.listOwnTransfers("in")).transfers).toEqual([]);
  });

  it("is refused when it's closed as the answer is being kept", async () => {
    const id = await asked(member, of("Oliver Bennett"));
    const files = own("Oliver Bennett");
    const uploaded = await sendRequest(files, answering(id));
    // Closed after Send's own check of it, while storage is asked.
    const arrived = storage.arrived.bind(storage);
    const spy = vi
      .spyOn(storage, "arrived")
      .mockImplementationOnce(async (...args) => {
        await member.closeFileRequest(id, "cancelled");
        return arrived(...args);
      });

    expect(await files.send(uploaded)).toEqual(refusal("requestClosed"));
    spy.mockRestore();
    expect((await files.listOwnTransfers("in")).transfers).toEqual([]);
  });

  it("isn't listed to its team once it's another team's, nor named on it", async () => {
    const id = await asked(member, {
      operationsTeamId: teamId("UK Payroll Team"),
      counterparty: counterparty("Hannah Price"),
      ...wanted,
    });
    const answer = await available(db, storage, {
      as: own("Hannah Price"),
      ...answering(id, "Secret"),
    });
    await administrator.giveTeam(answer.id, teamId("Portugal Payroll Team"));

    expect((await member.readFileRequest(id))!.answers).toEqual([]);
    expect(await portugal.readTransfer(answer.id)).toMatchObject({
      title: "Secret",
      fileRequest: null,
    });
  });
});

const setLegalEntity = (set: {
  archived?: boolean;
  payrollProviderId?: string | null;
}) =>
  db.updateTable("legalEntityCopies").set(set).where("id", "=", acme).execute();

it("hides what a recalled answer held from the team, but not from an Administrator", async () => {
  const id = await asked(member, of("Oliver Bennett"));
  const oliver = own("Oliver Bennett");
  const answer = await available(db, storage, {
    as: oliver,
    recipient: { fileRequestId: id },
    title: "Secret",
  });
  expect(
    await oliver.recall(answer.id, {
      side: "counterparty",
      reason: "wrong_file",
      note: "",
    }),
  ).toMatchObject({ ok: true });

  expect(await member.readFileRequest(id)).toMatchObject({
    answer: null,
    answers: [{ status: "recalled", title: null, kinds: ["payslip"] }],
  });
  expect(await administrator.readFileRequest(id)).toMatchObject({
    answers: [{ title: "Secret" }],
  });
});

describe("a list of them", () => {
  it("has the Open ones first, the soonest due before the rest", async () => {
    const make = async (title: string, dueOn: string | null) => {
      const id = await asked(member, {
        ...of("Acme Construction"),
        title,
        dueOn,
      });
      return id;
    };
    const closed = await make("Closed", "2098-01-01");
    await member.closeFileRequest(closed, "completed");
    await make("No date", null);
    await make("Later", "2099-02-01");
    await make("Sooner", "2099-01-01");

    const titles = (requests: { title: string | null }[]) =>
      requests.map(({ title }) => title);
    const mine = (await member.listFileRequests()).fileRequests.filter(
      ({ counterparty }) => counterparty.name === "Acme Construction",
    );
    expect(titles(mine)).toEqual(["Sooner", "Later", "No date", "Closed"]);
    const theirs = await own("Acme Construction").listOwnFileRequests();
    expect(titles(theirs.fileRequests)).toEqual(["Sooner", "Later", "No date"]);
  });

  it("holds ten to a page, each side's own", async () => {
    for (let i = 0; i < 11; i++) {
      await asked(member, of("Acme Construction"));
    }

    const second = await own("Acme Construction").listOwnFileRequests(2);
    expect(second).toMatchObject({ page: 2, pages: 2 });
    expect(second.fileRequests).toHaveLength(1);
    expect((await member.listFileRequests()).fileRequests).toHaveLength(10);
  });
});
