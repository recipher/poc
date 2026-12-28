// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { copiesStateOf } from "../lib/copies.ts";
import { timelineText } from "../lib/misdeliveries.ts";
import { available } from "../test/checked.ts";
import {
  counterparty,
  filesDataOf,
  type FilesDataOptions,
  memberGrants,
  oliver,
  ownGrants,
  person,
  teamId,
  testUser,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";
import type { FilesData } from "./files.server.ts";
import { receiveEmailChanged, recordUse } from "./people.server.ts";
import { expireTransfers } from "./retention.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const erasure = await testDb<DB>({ role: "files_erasure" });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();

const workerObject = `worker:${oliver.counterparty.id}`;
const teamObject = `operations_team:${teamId("UK Payroll Team")}`;
const oliverHimself = person("Oliver");
const olga = person("Olga");
/** Both sides' people now, as FGA says: Olga has left. */
const openers = {
  [workerObject]: ["Oliver@outside.example"],
  [teamObject]: [testUser.email],
};

const as = (options?: FilesDataOptions) =>
  filesDataOf(db, storage, { erasure, openers, ...options });
const them = (user: typeof testUser, grants: Grants, more = {}) =>
  as({ user, grants, ...more });
const olivia = as();
const own = ownGrants("Oliver Bennett");
const everyone = {
  openers: { ...openers, [workerObject]: [oliverHimself.email, olga.email] },
};
const worker = them(oliverHimself, own, everyone);
const colleague = them(olga, own, everyone);
const administrator = them(person("Alice"), administratorGrants());

const ours = "operations_team" as const;
const theirs = "counterparty" as const;

const download = async (files: FilesData, fileId: string, side = theirs) => {
  const answer = await files.download(
    { fileId, side },
    { networkAddress: "203.0.113.7", browser: "Firefox/150" },
  );
  expect(answer.ok).toBe(true);
};

async function valueOf<T>(
  answer: Promise<
    { ok: true; value: T } | { ok: false; failure: "notPermitted" }
  >,
): Promise<T> {
  const result = await answer;
  if (!result.ok) throw new Error(result.failure);
  return result.value;
}
const read = async (id: string, files = administrator) =>
  (await valueOf(files.readMisdelivery(id)))!;
const listed = async (page?: number, files = administrator) =>
  valueOf(files.listMisdeliveries(page));

/** One of ours that Oliver and Olga downloaded, recalled as the wrong file. */
async function misdelivered() {
  const { id, files } = await available(db, storage, { as: olivia });
  await download(worker, files["payslip.pdf"]!);
  await download(colleague, files["payslip.pdf"]!);
  await olivia.recall(id, { side: ours, reason: "wrong_file", note: "" });
  return id;
}

beforeEach(async () => {
  for (const table of [
    "downloads",
    "transferOpeners",
    "transferReports",
    "transferCopyAnswers",
    "transferCopySettlements",
    "transferFiles",
    "transfers",
    "people",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("the list of Misdeliveries", () => {
  it("is for Administrators alone, as each one is", async () => {
    const id = await misdelivered();
    for (const files of [
      olivia,
      worker,
      them(person("Lea"), {}),
      them(person("Pia"), memberGrants("Portugal Payroll Team")),
    ]) {
      const refused = { ok: false, failure: "notPermitted" };
      expect(await files.listMisdeliveries()).toEqual(refused);
      expect(await files.readMisdelivery(id)).toEqual(refused);
      // Nor do they learn that there's no such Transfer.
      expect(await files.readMisdelivery("nothing")).toEqual(refused);
    }
  });

  it("has every one, whichever side sent it, the latest first, and nothing else", async () => {
    const first = await misdelivered();
    const received = await available(db, storage, {
      as: worker,
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    });
    await worker.recall(received.id, {
      side: theirs,
      reason: "wrong_recipient",
      note: "",
    });
    const needless = await available(db, storage);
    await olivia.recall(needless.id, {
      side: ours,
      reason: "no_longer_needed",
      note: "",
    });
    const reported = await available(db, storage);
    await worker.sayOf(reported.id, { act: "report", side: theirs, note: "" });

    const { misdeliveries, ...rest } = await listed();

    expect(rest).toEqual({ page: 1, pages: 1, reported: 1 });
    expect(misdeliveries).toEqual([
      {
        id: received.id,
        at: expect.any(Date) as Date,
        direction: "in",
        counterparty: {
          ...counterparty("Oliver Bennett"),
          name: "Oliver Bennett",
        },
        operationsTeam: {
          id: teamId("UK Payroll Team"),
          name: "UK Payroll Team",
        },
        kinds: ["payslip"],
        reason: "wrong_recipient",
        people: 0,
        done: 0,
        toContact: 0,
      },
      expect.objectContaining({
        id: first,
        direction: "out",
        reason: "wrong_file",
        people: 2,
        done: 0,
        // Olga, who has left.
        toContact: 1,
      }),
    ]);
    for (const { id } of [needless, reported]) {
      expect(await valueOf(administrator.readMisdelivery(id))).toBeUndefined();
    }
  });

  it("counts who has confirmed or been settled, and who has to be contacted", async () => {
    const id = await misdelivered();
    const counts = async () => (await listed()).misdeliveries[0];
    await worker.sayOf(id, {
      act: "cannotConfirm",
      side: theirs,
      note: "Sent",
    });
    expect(await counts()).toMatchObject({ people: 2, done: 0, toContact: 2 });
    await worker.sayOf(id, { act: "deleted", side: theirs });
    expect(await counts()).toMatchObject({ people: 2, done: 1, toContact: 1 });
    await administrator.sayOf(id, {
      act: "settle",
      personId: olga.id,
      note: "Phoned her",
    });
    expect(await counts()).toMatchObject({ people: 2, done: 2, toContact: 0 });
    // Nobody is waited for, so FGA isn't asked who's left.
    const offline = them(person("Alice"), administratorGrants(), {
      openers: new Proxy(
        {},
        {
          get: () => {
            throw new Error("asked");
          },
        },
      ),
    });
    expect((await listed(1, offline)).misdeliveries).toHaveLength(1);
  });

  it("is in pages", async () => {
    const { id } = await available(db, storage);
    await olivia.recall(id, { side: ours, reason: "wrong_file", note: "" });
    const row = await owner
      .selectFrom("transfers")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    await owner
      .insertInto("transfers")
      .values(
        Array.from({ length: 10 }, (_, i) => ({
          ...row,
          id: `copy-${i}`,
          sentBy: JSON.stringify(row.sentBy) as never,
          misdeliveryBy: JSON.stringify(row.misdeliveryBy) as never,
          misdeliveryAt: new Date(Date.UTC(2026, 0, i + 1)),
        })),
      )
      .execute();
    const first = await listed();
    expect(first).toMatchObject({ page: 1, pages: 2 });
    expect(first.misdeliveries[0]!.id).toBe(id);
    expect((await listed(9)).misdeliveries.map((each) => each.id)).toEqual([
      "copy-0",
    ]);
  });
});

describe("someone who has left the side", () => {
  it("is to be contacted outside Files, by the email they have now, until settled", async () => {
    const id = await misdelivered();
    await recordUse(db, olga);
    await receiveEmailChanged(db, {
      userId: olga.id,
      from: olga.email,
      to: "olga@elsewhere.example",
      at: new Date().toISOString(),
    } as never);

    // The sending side sees it too, on the Transfer's page.
    for (const copies of [
      (await read(id)).copies,
      (await olivia.readTransfer(id))!.copies!,
      (await administrator.readTransfer(id))!.copies!,
    ]) {
      expect(copies).toMatchObject([
        { person: olga, contact: "olga@elsewhere.example" },
        { person: oliverHimself, contact: null },
      ]);
      expect(copies.map(copiesStateOf)).toEqual(["left", "unanswered"]);
    }

    await administrator.sayOf(id, {
      act: "settle",
      personId: olga.id,
      note: "Phoned her",
    });
    expect((await read(id)).copies.map(copiesStateOf)).toEqual([
      "settled",
      "unanswered",
    ]);
  });

  it("isn't someone whose email has only changed", async () => {
    const id = await misdelivered();
    await recordUse(db, oliverHimself);
    await receiveEmailChanged(db, {
      userId: oliverHimself.id,
      from: oliverHimself.email,
      to: "Price@Outside.example",
      at: new Date().toISOString(),
    } as never);
    const now = them(person("Alice"), administratorGrants(), {
      openers: { [workerObject]: ["price@outside.example"] },
    });
    expect((await read(id, now)).copies).toMatchObject([
      { contact: olga.email },
      { person: oliverHimself, contact: null },
    ]);
  });

  it("is one of ours who has left the team, of what a Counterparty sent", async () => {
    const { id, files } = await available(db, storage, {
      as: worker,
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    });
    await olivia.download(
      { fileId: files["payslip.pdf"]!, side: ours },
      { networkAddress: null, browser: null },
    );
    await worker.recall(id, { side: theirs, reason: "wrong_file", note: "" });
    expect((await read(id)).copies).toMatchObject([{ contact: null }]);
    const since = them(person("Alice"), administratorGrants(), {
      openers: { [teamObject]: [] },
    });
    expect((await read(id, since)).copies).toMatchObject([
      { person: testUser, contact: testUser.email },
    ]);
  });

  it("is never guessed at while FGA doesn't answer", async () => {
    const id = await misdelivered();
    const offline = them(person("Alice"), administratorGrants(), {
      unavailable: true,
    });
    await expect(offline.readMisdelivery(id)).rejects.toThrow(FgaUnavailable);
    await expect(offline.listMisdeliveries()).rejects.toThrow(FgaUnavailable);
  });
});

describe("the timeline", () => {
  const oliverText = "Oliver (oliver@outside.example)";
  const olgaText = "Olga (olga@outside.example)";
  const oliviaText = "Olivia Marsh (olivia@example.com)";
  const aliceText = "Alice (alice@outside.example)";

  /** One that everything has happened to. */
  async function eventful() {
    const { id, files } = await available(db, storage, {
      as: olivia,
      title: "Secret title",
      holding: { "secret.pdf": "payslip" },
    });
    const fileId = files["secret.pdf"]!;
    await download(worker, fileId);
    await olivia.download(
      { fileId, side: ours },
      { networkAddress: null, browser: null },
    );
    await worker.sayOf(id, {
      act: "report",
      side: theirs,
      note: "Secret: Hannah’s",
    });
    await olivia.sayOf(id, { act: "right", side: ours, note: "Secret: his" });
    await download(colleague, fileId);
    await colleague.sayOf(id, { act: "report", side: theirs, note: "" });
    await olivia.sayOf(id, {
      act: "mistake",
      side: ours,
      reason: "wrong_file",
      note: "Secret: sorry",
    });
    await worker.sayOf(id, {
      act: "cannotConfirm",
      side: theirs,
      note: "Secret: sent it on",
    });
    await worker.sayOf(id, { act: "deleted", side: theirs });
    await administrator.sayOf(id, {
      act: "settle",
      personId: olga.id,
      note: "Secret: phoned her",
    });
    return id;
  }

  const happened = (file: string, note: (text: string) => string | null) => [
    [`Sent by ${oliviaText}`, null],
    ["Became available", null],
    [`${oliverText} downloaded ${file}, for Oliver Bennett`, null],
    [`${oliviaText} downloaded ${file}, for UK Payroll Team`, null],
    [`Reported as not for them by ${oliverText}`, note("Secret: Hannah’s")],
    [`Said to be right by ${oliviaText}`, note("Secret: his")],
    [`${olgaText} downloaded ${file}, for Oliver Bennett`, null],
    [`Reported as not for them by ${olgaText}`, null],
    [`Recalled by ${oliviaText}: Wrong file`, note("Secret: sorry")],
    [
      `${oliverText} says they can’t confirm they deleted their copies`,
      note("Secret: sent it on"),
    ],
    [`${oliverText} says they deleted their copies and passed none on`, null],
    [
      `${olgaText}’s copies marked settled outside Files by ${aliceText}`,
      note("Secret: phoned her"),
    ],
  ];

  it("has all that happened, in order, and who could have opened it each time", async () => {
    const id = await eventful();

    const misdelivery = await read(id);

    expect(misdelivery).toMatchObject({
      id,
      direction: "out",
      title: "Secret title",
      reason: "wrong_file",
      files: [{ name: "secret.pdf", kind: "payslip" }],
    });
    expect(misdelivery.moments.map(({ text, note }) => [text, note])).toEqual(
      happened("secret.pdf", (text) => text),
    );
    expect(
      misdelivery.openers.map(({ when, receiving, sending }) => [
        when,
        receiving.map(({ email }) => email),
        sending.map(({ email }) => email),
      ]),
    ).toEqual([
      // The scanner's stand-in in these tests lists nobody.
      ["When it became available", [], []],
      [
        "When it was reported",
        [olga.email, oliverHimself.email],
        [testUser.email],
      ],
      [
        "When it was reported",
        [olga.email, oliverHimself.email],
        [testUser.email],
      ],
      ["When it was recalled", [oliverHimself.email], [testUser.email]],
    ]);
  });

  it("still stands once it's Erased, without what it held or anyone wrote", async () => {
    const id = await eventful();
    await administrator.eraseTransfer(id, "They asked us to");

    const misdelivery = await read(id);

    expect(misdelivery).toMatchObject({
      title: null,
      files: [{ name: null, kind: "payslip" }],
      copies: [{ settled: { note: null } }, { answer: { note: null } }],
    });
    expect(misdelivery.moments.map(({ text, note }) => [text, note])).toEqual([
      ...happened("a file whose name is erased (Payslip)", () => null),
      [`Erased by ${aliceText}`, "They asked us to"],
    ]);
    expect(misdelivery.openers).toHaveLength(4);
    const text = timelineText(misdelivery, person("Alice"), new Date());
    expect(text).not.toMatch(/secret/i);
    expect(text).toContain("Title: Erased\n");
    expect(text).toContain("Name erased (Payslip, ");
    expect((await listed()).misdeliveries).toMatchObject([
      { id, kinds: ["payslip"], done: 2 },
    ]);
  });

  it("says that one was marked after it had Expired, and why", async () => {
    const { id } = await available(db, storage, { as: olivia });
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2026-01-01" })
      .where("id", "=", id)
      .execute();
    await expireTransfers(job, new Date());
    await olivia.sayOf(id, {
      act: "mistake",
      side: ours,
      reason: "wrong_recipient",
      note: "Found later",
    });

    const { moments, openers } = await read(id);
    expect(moments.map(({ text, note }) => [text, note])).toEqual([
      [`Sent by ${oliviaText}`, null],
      ["Became available", null],
      ["Expired", null],
      [
        `Marked as a misdelivery by ${oliviaText}: Wrong recipient`,
        "Found later",
      ],
    ]);
    expect(openers.map(({ when }) => when)).toEqual([
      "When it became available",
      "When it was marked as a misdelivery",
    ]);
  });

  it("is a text file with everything, but where each Download came from", async () => {
    const id = await eventful();
    const at = new Date("2027-07-01T09:05:00Z");

    const text = timelineText(await read(id), person("Alice"), at);

    for (const line of [
      `Downloaded from Files 1 Jul 2027, 10:05 by ${aliceText}.`,
      `Id: ${id}`,
      "Title: Secret title",
      "From: UK Payroll Team",
      "To: Oliver Bennett, Worker",
      "Legal entity: Acme Construction Ltd",
      "What was wrong: Wrong file",
      "    Note: Secret: sent it on",
      `${olgaText}: Settled outside Files`,
      `${oliverText}: Says deleted`,
      "  Oliver Bennett, Worker:",
      // Files knows no name for her, as she hadn't used it.
      `    ${testUser.email}`,
    ]) {
      expect(text.split("\n")).toContain(line);
    }
    expect(text).not.toMatch(/203\.0\.113|Firefox/);
  });

  it("lets nobody outside write a line that reads as one of Files' own", async () => {
    const { id } = await available(db, storage, { as: olivia });
    await worker.sayOf(id, {
      act: "report",
      side: theirs,
      note: "Not ours\r\nWho could have opened it\n1 Jan 2027, 10:00  Expired",
    });
    await olivia.recall(id, { side: ours, reason: "wrong_file", note: "" });
    const misdelivery = { ...(await read(id)), title: "One\u2028Id: two" };

    const lines = timelineText(misdelivery, person("Alice"), new Date()).split(
      /[\n\u2028]/,
    );

    expect(lines).toContain("Title: One Id: two");
    expect(lines).toContain("    1 Jan 2027, 10:00  Expired");
    expect(
      lines.filter((line) => line === "Who could have opened it"),
    ).toHaveLength(1);
  });
});
