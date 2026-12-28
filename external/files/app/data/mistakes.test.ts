// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { noFilters } from "../lib/everything.ts";
import type { MistakeRequest } from "../lib/mistakes.ts";
import type {
  TransferDirection,
  TransferSide,
  TransferStatus,
} from "../lib/transfers.ts";
import { available, end } from "../test/checked.ts";
import {
  administratorIn,
  asked,
  counterparty,
  filesDataOf,
  type FilesDataOptions,
  memberGrants,
  oliver,
  ownGrants,
  person,
  sent,
  teamId,
  testUser,
} from "../test/data.ts";
import { keysIn, testStorage } from "../test/storage.ts";
import type { FilesData } from "./files.server.ts";
import { receiveEmailChanged } from "./people.server.ts";
import { expireTransfers } from "./retention.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const erasure = await testDb<DB>({ role: "files_erasure" });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();

const as = (options?: FilesDataOptions) =>
  filesDataOf(db, storage, { erasure, ...options });
const them = (name: string, grants: Grants) =>
  as({ user: person(name), grants });
const olivia = as();
const noah = them("Noah", memberGrants("UK Payroll Team"));
const worker = them("Oliver", ownGrants("Oliver Bennett"));
const colleague = them("Olga", ownGrants("Oliver Bennett"));
const administrator = them("Alice", administratorGrants());

const ours = "operations_team" as const;
const theirs = "counterparty" as const;
const yes = { ok: true, value: undefined };
const no = (failure: string) => ({ ok: false, failure });

const report = (side: TransferSide, note = "") =>
  ({ act: "report", side, note }) satisfies MistakeRequest;
const right = (side: TransferSide, note = "") =>
  ({ act: "right", side, note }) satisfies MistakeRequest;
const mistake = (side: TransferSide, note = "") =>
  ({
    act: "mistake",
    side,
    reason: "wrong_recipient",
    note,
  }) satisfies MistakeRequest;
const deleted = (side: TransferSide) =>
  ({ act: "deleted", side }) satisfies MistakeRequest;
const cannot = (side: TransferSide, note = "Secret: I forwarded it") =>
  ({ act: "cannotConfirm", side, note }) satisfies MistakeRequest;
const settle = (name: string, note = "Secret: she shredded it") =>
  ({
    act: "settle",
    userId: person(name).id,
    note,
  }) satisfies MistakeRequest;

/** What each test's Transfer holds: nothing here may outlast its hiding. */
const secret = {
  title: "Secret title",
  message: "Secret message",
  holding: { "secret.pdf": "payslip", "secret-too.csv": "other" },
} as const;
const anythingSecret = /secret|wrong_recipient|misdelivery":(true|\{)/i;

/** Which side sends each way, and which people are on each. */
const ways = {
  out: { by: olivia, sender: ours, to: worker, receiver: theirs },
  in: { by: worker, sender: theirs, to: olivia, receiver: ours },
} as const;
const eachWay = ["out", "in"] as const;

/** One that both sides see, sent this way. */
async function made(direction: TransferDirection, parts: object = {}) {
  return available(db, storage, {
    as: ways[direction].by,
    ...secret,
    ...(direction === "in" && {
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    }),
    ...parts,
  });
}

/** Its last day gone, as the hourly job then leaves it. */
async function expired(id: string) {
  await db
    .updateTable("transfers")
    .set({ expiresOn: "2026-01-01" })
    .where("id", "=", id)
    .execute();
  await expireTransfers(job, new Date());
}

const download = (
  files: FilesData,
  { files: held }: { files: Record<string, string> },
  side: TransferSide,
) =>
  files.download(
    { fileId: held["secret.pdf"]!, side },
    { networkAddress: null, browser: null },
  );

const ofTheirs = async (
  files: FilesData,
  direction: TransferDirection,
  id: string,
) =>
  (await files.listOwnTransfers(direction)).transfers.find(
    (each) => each.id === id,
  );
const row = (id: string) =>
  db
    .selectFrom("transfers")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
const openersOf = (id: string) =>
  db
    .selectFrom("transferOpeners")
    .select(["version", "side", "email", "name"])
    .where("transferId", "=", id)
    .orderBy("version")
    .orderBy("side")
    .orderBy("email")
    .execute();

/** All that Files' data tells someone of the Transfer `id`, as text. */
async function told(files: FilesData, id: string) {
  const { entries } = await files.listEverything();
  const toDo = await files.readToDo();
  return JSON.stringify([
    entries.filter((each) => each.id === id),
    Object.values(toDo).map((group) =>
      group.entries.filter((each) => each.id === id),
    ),
    await ofTheirs(files, "out", id),
    await ofTheirs(files, "in", id),
    await files.listOwnCopies(),
    await files.readTransfer(id),
    await files.readCounterparty(counterparty("Oliver Bennett")),
  ]);
}

/** Who has the Transfer `id` among their possible mistakes, and why. */
const mistakesFor = async (files: FilesData, id: string) =>
  (await files.readToDo()).mistakes.entries.find((each) => each.id === id)
    ?.asks;

beforeEach(async () => {
  for (const table of [
    "downloads",
    "transferOpeners",
    "transferReports",
    "transferCopyAnswers",
    "transferCopySettlements",
    "transferFiles",
    "transfers",
    "fileRequests",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("saying it isn't for us", () => {
  it.each(eachWay)(
    "stops the receiving side's downloads alone, and its status and date stay: %s",
    async (direction) => {
      const { by, sender, to, receiver } = ways[direction];
      const transfer = await made(direction);
      const before = await row(transfer.id);

      expect(
        await to.sayOf(transfer.id, report(receiver, "Not our worker")),
      ).toEqual(yes);

      expect(await download(to, transfer, receiver)).toEqual(no("reported"));
      expect(await download(by, transfer, sender)).toMatchObject({ ok: true });
      expect(await row(transfer.id)).toMatchObject({
        status: "available",
        expiresOn: before.expiresOn,
        reportedAt: expect.any(Date) as Date,
      });
      expect(await keysIn(storage.link)).toContain(
        (
          await db
            .selectFrom("transferFiles")
            .select("storageKey")
            .where("id", "=", transfer.files["secret.pdf"]!)
            .executeTakeFirstOrThrow()
        ).storageKey,
      );
    },
  );

  it("shows both sides who, when and why, and our people's names to neither Counterparty", async () => {
    const out = await made("out");
    await worker.sayOf(out.id, report(theirs, "Meant for Hannah"));
    for (const files of [olivia, administrator]) {
      expect(await files.readTransfer(out.id)).toMatchObject({
        reported: true,
        answerable: true,
        recallable: false,
        markable: false,
        reports: [
          { by: person("Oliver"), note: "Meant for Hannah", answer: null },
        ],
        changes: [{ by: person("Oliver"), after: { reported: true } }, {}, {}],
      });
    }
    expect(await ofTheirs(worker, "out", out.id)).toMatchObject({
      reported: true,
      reportable: false,
      downloadable: false,
      title: "Secret title",
      report: { by: "Oliver", note: "Meant for Hannah", right: null },
    });

    const received = await made("in");
    await olivia.sayOf(received.id, report(ours, "Not our payroll"));
    const seen = await ofTheirs(worker, "in", received.id);
    expect(seen).toMatchObject({
      reported: true,
      answerable: true,
      recallable: false,
      downloadable: true,
      report: { by: null, note: "Not our payroll" },
    });
    expect(JSON.stringify(seen)).not.toContain(testUser.name);
    expect(JSON.stringify(seen)).not.toContain(testUser.email);
  });

  it("keeps what's written out of History", async () => {
    const { id } = await made("out");
    await worker.sayOf(id, report(theirs, "Meant for Hannah"));
    await olivia.sayOf(id, right(ours, "It is for Oliver"));
    await worker.sayOf(id, report(theirs));
    await olivia.sayOf(id, mistake(ours, "Hannah's after all"));

    const kept = await db
      .selectFrom("history")
      .selectAll()
      .where("recordId", "=", id)
      .execute();
    expect(JSON.stringify(kept)).not.toMatch(/hannah|is for|wrong_/i);
  });

  it("is for the receiving side alone, as that side", async () => {
    const { id } = await made("out");
    const received = await made("in");
    for (const [files, transfer, side] of [
      [worker, id, ours],
      [olivia, id, ours],
      [olivia, id, theirs],
      [administrator, id, theirs],
      [them("Paula", ownGrants("Acme Construction")), id, theirs],
      [them("Lea", {}), id, theirs],
      [worker, received.id, theirs],
      [administrator, received.id, ours],
      [them("Pia", memberGrants("Portugal Payroll Team")), received.id, ours],
    ] as const) {
      expect(await files.sayOf(transfer, report(side))).toEqual(
        no("notPermitted"),
      );
    }
    expect(await worker.sayOf("nothing", report(theirs))).toEqual(
      no("notPermitted"),
    );
    expect((await row(id)).reportedAt).toBeNull();
    expect((await row(received.id)).reportedAt).toBeNull();
  });

  it("is of one that's Available or Expired, and once at a time", async () => {
    const checking = await sent(olivia, secret);
    // Nor do they learn that there is one.
    expect(await worker.sayOf(checking, report(theirs))).toEqual(
      no("notPermitted"),
    );
    const refused = await sent(worker, {
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    });
    await end(db, storage, refused, "THREATS_FOUND", "payslip.pdf");
    expect(await olivia.sayOf(refused, report(ours))).toEqual(no("finished"));

    const over = await made("out");
    await expired(over.id);
    const both = await Promise.all([
      worker.sayOf(over.id, report(theirs)),
      colleague.sayOf(over.id, report(theirs)),
    ]);
    expect(both).toContainEqual(yes);
    expect(both).toContainEqual(no("alreadyReported"));
    expect(await worker.readTransfer(over.id)).toBeUndefined();
    expect((await row(over.id)).status).toBe("expired");

    const recalled = await made("out");
    await olivia.recall(recalled.id, {
      side: ours,
      reason: "no_longer_needed",
      note: "",
    });
    expect(await worker.sayOf(recalled.id, report(theirs))).toEqual(
      no("finished"),
    );
  });

  it("is never refused because FGA didn't answer", async () => {
    const { id } = await made("out");
    await expect(
      as({ unavailable: true }).sayOf(id, report(theirs)),
    ).rejects.toThrow(FgaUnavailable);
    expect((await row(id)).reportedAt).toBeNull();
  });

  it("comes before a want of an Overseas basis", async () => {
    const liffey = counterparty("Liffey Payroll Bureau");
    const transfer = await available(db, storage, {
      ...secret,
      recipient: {
        legalEntityId: (
          await db
            .selectFrom("legalEntityCopies")
            .select("id")
            .where("legalName", "=", "Acme Construction Ireland Ltd")
            .executeTakeFirstOrThrow()
        ).id,
        counterparty: liffey,
      },
    });
    const pat = them("Pat", ownGrants("Liffey Payroll Bureau"));
    await db
      .updateTable("payrollProviderCopies")
      .set({ overseasBasisReviewDate: "2026-01-01" })
      .where("id", "=", liffey.id)
      .execute();
    expect(await download(pat, transfer, theirs)).toEqual(
      no("noOverseasBasis"),
    );
    await pat.sayOf(transfer.id, report(theirs));
    expect(await download(pat, transfer, theirs)).toEqual(no("reported"));
    expect(await ofTheirs(pat, "out", transfer.id)).toMatchObject({
      needsOverseasBasis: false,
    });
  });
});

describe("answering that it was right", () => {
  it.each(eachWay)(
    "opens it again, with a note, and its expiry date doesn't move: %s",
    async (direction) => {
      const { by, sender, to, receiver } = ways[direction];
      const transfer = await made(direction);
      const { expiresOn } = await row(transfer.id);
      await to.sayOf(transfer.id, report(receiver));

      expect(
        await by.sayOf(transfer.id, right(sender, "Check the pay date")),
      ).toEqual(yes);

      expect(await download(to, transfer, receiver)).toMatchObject({
        ok: true,
      });
      expect(await row(transfer.id)).toMatchObject({
        status: "available",
        expiresOn,
        reportedAt: null,
        misdeliveryAt: null,
      });
      // The receiving side reads why, and may say so again.
      if (direction === "out") {
        const seen = await ofTheirs(worker, "out", transfer.id);
        expect(seen).toMatchObject({
          reported: false,
          reportable: true,
          report: { right: { note: "Check the pay date" } },
        });
        expect(JSON.stringify(seen)).not.toContain(testUser.name);
      } else {
        expect(await olivia.readTransfer(transfer.id)).toMatchObject({
          reportable: true,
          reports: [
            {
              by: testUser,
              answer: {
                said: "right",
                by: person("Oliver"),
                note: "Check the pay date",
              },
            },
          ],
          changes: [{ after: { reported: false } }, {}, {}, {}],
        });
      }
      expect(await by.sayOf(transfer.id, right(sender))).toEqual(
        no("notReported"),
      );
      expect(await to.sayOf(transfer.id, report(receiver))).toEqual(yes);
    },
  );

  it("doesn't open one that has Expired since", async () => {
    const transfer = await made("out");
    await worker.sayOf(transfer.id, report(theirs));
    await expired(transfer.id);
    expect((await row(transfer.id)).reportedAt).not.toBeNull();

    expect(await olivia.sayOf(transfer.id, right(ours))).toEqual(yes);

    expect(await download(worker, transfer, theirs)).toEqual(no("unavailable"));
  });

  it("is for whoever may recall it: an Administrator only when our side sent it", async () => {
    const out = await made("out");
    const received = await made("in");
    await worker.sayOf(out.id, report(theirs));
    await olivia.sayOf(received.id, report(ours));

    for (const act of [right, mistake]) {
      for (const [files, id, side] of [
        [worker, out.id, theirs],
        [worker, out.id, ours],
        [them("Pia", memberGrants("Portugal Payroll Team")), out.id, ours],
        [olivia, received.id, ours],
        [administrator, received.id, ours],
        [administrator, received.id, theirs],
        [them("Paula", ownGrants("Acme Construction")), received.id, theirs],
      ] as const) {
        expect(await files.sayOf(id, act(side))).toEqual(no("notPermitted"));
      }
    }
    expect(await noah.sayOf(out.id, right(ours))).toEqual(yes);
    await worker.sayOf(out.id, report(theirs));
    expect(await administrator.sayOf(out.id, right(ours))).toEqual(yes);
    expect(await colleague.sayOf(received.id, right(theirs))).toEqual(yes);
  });
});

describe("a Misdelivery", () => {
  it.each(eachWay)(
    "is made by agreeing, which recalls one that's still Available: %s",
    async (direction) => {
      const { by, sender, to, receiver } = ways[direction];
      const { id } = await made(direction);
      await to.sayOf(id, report(receiver));

      expect(await by.sayOf(id, mistake(sender, "Sorry"))).toEqual(yes);

      expect(await row(id)).toMatchObject({
        status: "recalled",
        message: null,
        filesDeletedAt: expect.any(Date) as Date,
        recallReason: "wrong_recipient",
        recallNote: "Sorry",
        reportedAt: null,
        misdeliveryAt: expect.any(Date) as Date,
        misdeliveryBy: direction === "out" ? testUser : person("Oliver"),
        misdeliveryReason: "wrong_recipient",
      });
      expect(
        await db
          .selectFrom("transferReports")
          .select(["answer", "answeredBy"])
          .execute(),
      ).toEqual([
        {
          answer: "mistake",
          answeredBy: direction === "out" ? testUser : person("Oliver"),
        },
      ]);
    },
  );

  it.each([
    ["wrong_recipient", true],
    ["wrong_file", true],
    ["no_longer_needed", false],
  ] as const)(
    "is made by a recall for a mistake: %s",
    async (reason, isOne) => {
      const { id } = await made("out");
      await olivia.recall(id, { side: ours, reason, note: "" });

      const seen = await administrator.readTransfer(id);
      if (isOne) {
        expect(seen!.misdelivery).toMatchObject({ reason, by: testUser });
      } else {
        expect(seen!.misdelivery).toBeNull();
      }
      const { shown } = (await olivia.listEverything()).entries[0]!;
      expect(shown).toEqual(["recalled", ...(isOne ? ["misdelivery"] : [])]);
    },
  );

  it("is never made of one that never became Available", async () => {
    const id = await sent(olivia, secret);
    await olivia.recall(id, { side: ours, reason: "wrong_file", note: "" });
    expect((await row(id)).misdeliveryAt).toBeNull();
    expect(await olivia.sayOf(id, mistake(ours))).toEqual(no("finished"));
    const refused = await sent(olivia);
    await end(db, storage, refused, "THREATS_FOUND", "payslip.pdf");
    expect(await olivia.sayOf(refused, mistake(ours))).toEqual(no("finished"));
    expect(await olivia.readTransfer(refused)).toMatchObject({
      markable: false,
    });
  });

  it.each(eachWay)(
    "is made of a finished one later, whose status stays: %s",
    async (direction) => {
      const { by, sender } = ways[direction];
      const gone = await made(direction);
      await expired(gone.id);
      const taken = await made(direction);
      await by.recall(taken.id, {
        side: sender,
        reason: "no_longer_needed",
        note: "",
      });
      const erased = await made(direction);
      await administrator.eraseTransfer(erased.id, "Asked to");

      for (const [{ id }, status] of [
        [gone, "expired"],
        [taken, "recalled"],
        [erased, "erased"],
      ] as const) {
        expect(await by.sayOf(id, mistake(sender, "Found later"))).toEqual(yes);
        expect(await administrator.readTransfer(id)).toMatchObject({
          status,
          markable: false,
          misdelivery: { reason: "wrong_recipient", note: "Found later" },
        });
        expect(await by.sayOf(id, mistake(sender))).toEqual(
          no("alreadyMistake"),
        );
      }
    },
  );

  it("isn't dodged by recalling a Reported one as no longer needed", async () => {
    const { id } = await made("out");
    await worker.sayOf(id, report(theirs));

    expect(
      await olivia.recall(id, {
        side: ours,
        reason: "no_longer_needed",
        note: "",
      }),
    ).toEqual(no("reported"));
    expect((await row(id)).status).toBe("available");
  });

  it("doesn't answer its File request, nor count as having sent to them before", async () => {
    const fileRequestId = await asked(olivia, {
      ...oliver,
      title: "Hours",
      kinds: ["other"],
      dueOn: null,
    });
    const answer = await made("in", { recipient: { fileRequestId } });
    await expired(answer.id);
    expect(await olivia.readFileRequest(fileRequestId)).toMatchObject({
      answer: "answered",
    });
    await worker.sayOf(answer.id, mistake(theirs));
    const request = await olivia.readFileRequest(fileRequestId);
    expect(request).toMatchObject({ answer: null, answers: [{ title: null }] });
    expect(JSON.stringify(request)).not.toMatch(/secret t|misdelivery":true/i);
    expect(
      (
        await olivia.listEverything({
          filters: { ...noFilters, statuses: ["answered"] },
        })
      ).found,
    ).toBe(0);

    const out = await made("out");
    await expired(out.id);
    const first = async () => {
      const review = await olivia.review({ ...oliver, fileNames: [] });
      return review.ok && review.value.firstSend;
    };
    expect(await first()).toBe(false);
    await olivia.sayOf(out.id, mistake(ours));
    expect(await first()).toBe(true);
  });

  it.each(
    eachWay.flatMap((direction) =>
      (["agreed", "recalled", "marked", "marked once reported"] as const).map(
        (how) => [how, direction] as const,
      ),
    ),
  )(
    "hides from its receiving side all it held, and why: %s, %s",
    async (how, direction) => {
      const { by, sender, to, receiver } = ways[direction];
      const transfer = await made(direction);
      const { id } = transfer;
      await download(to, transfer, receiver);
      await download(by, transfer, sender);
      expect(await told(to, id)).toMatch(anythingSecret);
      if (how === "marked" || how === "marked once reported") {
        await expired(id);
      }
      if (how !== "recalled" && how !== "marked") {
        await to.sayOf(id, report(receiver, "Secret: this is Hannah's"));
      }

      if (how === "recalled") {
        await by.recall(id, {
          side: sender,
          reason: "wrong_recipient",
          note: "Secret note",
        });
      } else await by.sayOf(id, mistake(sender, "Secret note"));

      const all = await told(to, id);
      expect(all).toContain(id);
      expect(all).not.toMatch(anythingSecret);
      const status: TransferStatus = how.startsWith("marked")
        ? "expired"
        : "recalled";
      const files = [
        { kind: "payslip", name: null, size: null },
        { kind: "other", name: null, size: null },
      ];
      if (direction === "in") {
        const seen = (await olivia.readTransfer(id))!;
        expect(seen).toMatchObject({
          status,
          title: null,
          message: null,
          recall: null,
          misdelivery: null,
          copies: null,
          reports: [],
          files,
          downloads: [{ side: ours }],
        });
        // When it was sent, Available, Reported and ended, and no more.
        expect(
          seen.changes.map(({ after }) => Object.keys(after).sort()),
        ).toEqual([
          ...(status === "recalled" ? [["status"]] : []),
          ...(how === "agreed" || how === "marked once reported"
            ? [["reported"]]
            : []),
          ...(status === "expired" ? [["status"]] : []),
          ["status"],
          ["direction", "operationsTeamId", "reported", "status"],
        ]);
      } else {
        const seen = await ofTheirs(worker, "out", id);
        expect(seen).toMatchObject({
          status,
          title: null,
          message: null,
          legalEntity: null,
          recall: null,
          misdelivery: null,
          copies: null,
          report: null,
          files,
          downloads: [{ by: "Oliver" }],
        });
        expect(all).not.toContain(testUser.name);
      }

      // Nor does any search, count or filter tell of it.
      for (const words of ["secret", "hannah", "title"]) {
        const none = await to.listEverything({ words });
        expect(none.found).toBe(0);
        for (const column of Object.values(none.options)) {
          expect(column.every(({ count }) => count === 0)).toBe(true);
        }
      }
      expect(
        (await to.listEverything()).options.statuses.map(({ value }) => value),
      ).not.toContain("misdelivery");
      const looked = await to.listEverything({
        filters: { ...noFilters, statuses: ["misdelivery"] },
      });
      expect(looked.found).toBe(0);

      // Its sending side and Administrators still have it all.
      expect(await told(by, id)).toMatch(/Secret title/);
      expect(await told(administrator, id)).toMatch(/Secret note/);
      expect(
        (await administrator.listEverything({ words: "secret" })).found,
      ).toBe(1);
    },
  );
});

describe("deleting copies", () => {
  /** A Misdelivery that Oliver and Olga downloaded, or our members did. */
  async function misdelivered(direction: TransferDirection) {
    const { by, sender, to, receiver } = ways[direction];
    const other = direction === "out" ? colleague : noah;
    const transfer = await made(direction);
    await download(to, transfer, receiver);
    await download(to, transfer, receiver);
    await download(other, transfer, receiver);
    // The sending side's own Downloads aren't copies to delete.
    await download(by, transfer, sender);
    await by.recall(transfer.id, {
      side: sender,
      reason: "wrong_file",
      note: "",
    });
    return { id: transfer.id, to, other, receiver, by };
  }

  it("is asked of each person who downloaded one of ours, until they confirm", async () => {
    const { id } = await misdelivered("out");

    expect(await worker.listOwnCopies()).toEqual([
      {
        id,
        counterparty: expect.objectContaining({ name: "Oliver Bennett" }),
        operationsTeam: "UK Payroll Team",
        sentAt: expect.any(Date),
        files: [
          {
            id: expect.any(String),
            kind: "payslip",
            downloadedAt: expect.any(Date),
          },
        ],
        answer: null,
        erased: false,
      },
    ]);
    // Not of someone there who downloaded none.
    const third = them("Orla", ownGrants("Oliver Bennett"));
    expect(await third.listOwnCopies()).toEqual([]);
    expect(await third.sayOf(id, deleted(theirs))).toEqual(no("notPermitted"));
    expect((await ofTheirs(third, "out", id))!.ownCopies).toBeNull();

    expect(await worker.sayOf(id, deleted(theirs))).toEqual(yes);
    expect(await worker.listOwnCopies()).toEqual([]);
    expect(await colleague.listOwnCopies()).toHaveLength(1);
    expect((await ofTheirs(worker, "out", id))!.ownCopies).toMatchObject({
      answer: { confirmed: true },
    });
    for (const again of [deleted(theirs), cannot(theirs)]) {
      expect(await worker.sayOf(id, again)).toEqual(no("alreadyConfirmed"));
    }
  });

  it("is asked of our own members too, on the Transfer and in To do", async () => {
    const { id } = await misdelivered("in");

    expect(await olivia.readTransfer(id)).toMatchObject({
      ownCopies: { answer: null },
      copies: null,
    });
    expect(await mistakesFor(olivia, id)).toBe("delete");
    await olivia.sayOf(id, deleted(ours));
    expect(await mistakesFor(olivia, id)).toBeUndefined();
    expect(await mistakesFor(noah, id)).toBe("delete");
    expect(
      await mistakesFor(them("Nina", memberGrants("UK Payroll Team")), id),
    ).toBeUndefined();
  });

  it("lets someone say they can't, and confirm later, keeping both", async () => {
    const { id } = await misdelivered("out");

    expect(await worker.sayOf(id, cannot(theirs))).toEqual(yes);
    expect(await worker.listOwnCopies()).toMatchObject([
      { answer: { confirmed: false, note: "Secret: I forwarded it" } },
    ]);
    expect(await worker.sayOf(id, deleted(theirs))).toEqual(yes);

    expect((await administrator.readTransfer(id))!.copies).toMatchObject([
      { person: person("Olga"), answer: null },
      { person: person("Oliver"), answer: { confirmed: true, note: null } },
    ]);
    expect(
      await db
        .selectFrom("transferCopyAnswers")
        .select(["userId", "userName", "userEmail", "confirmed", "note"])
        .orderBy("at")
        .execute(),
    ).toEqual([
      {
        userId: "auth0|oliver",
        userName: "Oliver",
        userEmail: "oliver@outside.example",
        confirmed: false,
        note: "Secret: I forwarded it",
      },
      {
        userId: "auth0|oliver",
        userName: "Oliver",
        userEmail: "oliver@outside.example",
        confirmed: true,
        note: null,
      },
    ]);
  });

  it("shows the sending side who hasn't answered or can't, and only Administrators why", async () => {
    const { id } = await misdelivered("out");
    await worker.sayOf(id, cannot(theirs));

    const copies = [
      { person: person("Olga"), answer: null },
      { person: person("Oliver"), answer: { confirmed: false } },
    ];
    for (const files of [olivia, administrator]) {
      expect((await files.readTransfer(id))!.copies).toMatchObject(copies);
    }
    expect(await told(administrator, id)).toContain("I forwarded it");
    for (const files of [olivia, noah, colleague]) {
      expect(await told(files, id)).not.toContain("I forwarded it");
    }
    // An Administrator who is a member of the team is still one.
    expect(
      await told(them("Ada", administratorIn("UK Payroll Team")), id),
    ).toContain("I forwarded it");
  });

  it("tells a Counterparty how many of us, never who or why", async () => {
    const { id } = await misdelivered("in");
    await olivia.sayOf(id, cannot(ours));

    expect(await ofTheirs(worker, "in", id)).toMatchObject({
      copies: { people: 2, confirmed: 0, cannotConfirm: 1 },
      misdelivery: { reason: "wrong_file" },
      ownCopies: null,
    });
    await noah.sayOf(id, deleted(ours));
    expect(await ofTheirs(worker, "in", id)).toMatchObject({
      copies: { people: 2, confirmed: 1, cannotConfirm: 1 },
    });
    const all = await told(worker, id);
    for (const hidden of [testUser.name, testUser.email, "Noah", "forwarded"]) {
      expect(all).not.toContain(hidden);
    }
  });

  it("takes no answer about one that isn't a Misdelivery, or as the other side", async () => {
    const transfer = await made("out");
    await download(worker, transfer, theirs);
    expect(await worker.sayOf(transfer.id, deleted(theirs))).toEqual(
      no("notPermitted"),
    );
    await olivia.recall(transfer.id, {
      side: ours,
      reason: "wrong_file",
      note: "",
    });
    expect(await worker.sayOf(transfer.id, deleted(ours))).toEqual(
      no("notPermitted"),
    );
    expect(await olivia.sayOf(transfer.id, deleted(ours))).toEqual(
      no("notPermitted"),
    );
  });

  it("is once, however many tabs say so together", async () => {
    const { id } = await misdelivered("out");
    const both = await Promise.all([
      worker.sayOf(id, deleted(theirs)),
      worker.sayOf(id, deleted(theirs)),
    ]);
    expect(both).toContainEqual(yes);
    expect(both).toContainEqual(no("alreadyConfirmed"));
  });
});

describe("settling copies outside Files", () => {
  /** A Misdelivery of ours that Oliver and Olga downloaded. */
  async function misdelivered() {
    const transfer = await made("out");
    await download(worker, transfer, theirs);
    await download(colleague, transfer, theirs);
    await olivia.recall(transfer.id, {
      side: ours,
      reason: "wrong_file",
      note: "",
    });
    return transfer.id;
  }

  it("takes a Misdelivery off every list once each person has confirmed or been settled", async () => {
    const id = await misdelivered();
    await worker.sayOf(id, cannot(theirs));

    expect(await administrator.sayOf(id, settle("Oliver"))).toEqual(yes);

    // Nobody waits for him, but for Olga still.
    expect(await worker.listOwnCopies()).toEqual([]);
    expect((await ofTheirs(worker, "out", id))!.ownCopies).toBeNull();
    for (const files of [olivia, noah, administrator]) {
      expect((await files.readToDo()).mistakes.entries).toMatchObject([
        { id, asks: "copies", left: 1, cannotConfirm: 0 },
      ]);
    }
    await colleague.sayOf(id, deleted(theirs));
    for (const files of [olivia, noah, administrator]) {
      expect(await mistakesFor(files, id)).toBeUndefined();
    }
    expect(await colleague.listOwnCopies()).toEqual([]);
  });

  it("takes one off our own members' lists too, whichever of them it is", async () => {
    const received = await made("in");
    await download(olivia, received, ours);
    await worker.recall(received.id, {
      side: theirs,
      reason: "wrong_file",
      note: "",
    });
    expect(await mistakesFor(olivia, received.id)).toBe("delete");

    await administrator.sayOf(received.id, {
      act: "settle",
      userId: testUser.id,
      note: "Secret: she showed us",
    });

    expect(await mistakesFor(olivia, received.id)).toBeUndefined();
    expect(await mistakesFor(administrator, received.id)).toBeUndefined();
    expect((await olivia.readTransfer(received.id))!.ownCopies).toBeNull();
    const seen = await ofTheirs(worker, "in", received.id);
    expect(seen).toMatchObject({
      copies: { people: 1, confirmed: 0, settled: 1, cannotConfirm: 0 },
    });
    expect(JSON.stringify(seen)).not.toMatch(/Alice|Olivia|showed us/);
  });

  it("is an Administrator's alone, of someone who has copies of a Misdelivery", async () => {
    const id = await misdelivered();
    for (const files of [olivia, worker, colleague, them("Lea", {})]) {
      expect(await files.sayOf(id, settle("Oliver"))).toEqual(
        no("notPermitted"),
      );
    }
    const live = await made("out");
    await download(worker, live, theirs);
    for (const [transfer, name] of [
      [id, "Orla"],
      [live.id, "Oliver"],
      ["nothing", "Oliver"],
    ] as const) {
      expect(await administrator.sayOf(transfer, settle(name))).toEqual(
        no("notPermitted"),
      );
    }
    expect(await mistakesFor(administrator, id)).toBe("copies");
  });

  it("is once, and not of what they've confirmed, though they may confirm after", async () => {
    const id = await misdelivered();
    await colleague.sayOf(id, deleted(theirs));
    expect(await administrator.sayOf(id, settle("Olga"))).toEqual(
      no("alreadySettled"),
    );
    const both = await Promise.all([
      administrator.sayOf(id, settle("Oliver")),
      administrator.sayOf(id, settle("Oliver")),
    ]);
    expect(both).toContainEqual(yes);
    expect(both).toContainEqual(no("alreadySettled"));

    expect(await worker.sayOf(id, deleted(theirs))).toEqual(yes);
    expect((await administrator.readTransfer(id))!.copies).toMatchObject([
      { person: person("Olga"), settled: null },
      {
        person: person("Oliver"),
        answer: { confirmed: true },
        settled: { by: person("Alice"), note: "Secret: she shredded it" },
      },
    ]);
  });

  it("shows the sending side that it was settled, and only Administrators how", async () => {
    const id = await misdelivered();
    await administrator.sayOf(id, settle("Olga"));

    expect((await olivia.readTransfer(id))!.copies).toMatchObject([
      { settled: { by: person("Alice"), note: null } },
      { settled: null },
    ]);
    expect(await told(olivia, id)).not.toContain("shredded");
    expect(await told(administrator, id)).toContain("shredded");
  });

  it("keeps what was settled out of History", async () => {
    const id = await misdelivered();
    await administrator.sayOf(id, settle("Olga"));
    const kept = await db
      .selectFrom("history")
      .selectAll()
      .where("recordId", "=", id)
      .execute();
    expect(JSON.stringify(kept)).not.toContain("shredded");
  });
});

describe("the evidence", () => {
  const workerObject = `worker:${oliver.counterparty.id}`;
  const teamObject = `operations_team:${teamId("UK Payroll Team")}`;
  /** Files as someone, while FGA says that `their` and `our` people are these. */
  const while_ = (
    name: string,
    grants: Grants,
    their: string[],
    our: string[],
  ) =>
    as({
      user: person(name),
      grants,
      openers: { [workerObject]: their, [teamObject]: our },
    });
  const own = ownGrants("Oliver Bennett");
  const member = memberGrants("UK Payroll Team");

  it("keeps who could open it when Reported, and when marked, as they were each time", async () => {
    const { id } = await made("out");
    await db
      .insertInto("people")
      .values({
        id: "auth0|first",
        name: "First Reader",
        email: "first@outside.example",
      })
      .onConflict((oc) => oc.doNothing())
      .execute();

    await while_(
      "Oliver",
      own,
      ["First@Outside.example"],
      ["one@ours.example", "two@ours.example"],
    ).sayOf(id, report(theirs));
    const reportedList = [
      {
        version: 3,
        side: theirs,
        email: "first@outside.example",
        name: "First Reader",
      },
      { version: 3, side: ours, email: "one@ours.example", name: null },
      { version: 3, side: ours, email: "two@ours.example", name: null },
    ];
    expect(await openersOf(id)).toEqual(reportedList);

    // Everyone has changed since, First Reader's own email and name included.
    await receiveEmailChanged(db, {
      userId: "auth0|first",
      from: "first@outside.example",
      to: "renamed@outside.example",
      at: new Date().toISOString(),
    } as never);
    await db
      .updateTable("people")
      .set({ name: "Renamed Reader" })
      .where("id", "=", "auth0|first")
      .execute();
    await expired(id);
    await while_(
      "Noah",
      member,
      ["renamed@outside.example"],
      ["three@ours.example"],
    ).sayOf(id, mistake(ours));

    expect(await openersOf(id)).toEqual([
      ...reportedList,
      {
        version: 5,
        side: theirs,
        email: "renamed@outside.example",
        name: "Renamed Reader",
      },
      { version: 5, side: ours, email: "three@ours.example", name: null },
    ]);
  });

  it("keeps who could open one that's recalled for a mistake, or by agreeing", async () => {
    const { id } = await made("out");
    await while_("Oliver", own, ["a@x.example"], []).sayOf(id, report(theirs));
    await while_("Noah", member, ["b@x.example"], []).sayOf(id, mistake(ours));

    expect(
      (await openersOf(id)).map(({ version, email }) => [version, email]),
    ).toEqual([
      [3, "a@x.example"],
      [4, "b@x.example"],
    ]);
  });

  it("isn't made without them, when FGA doesn't answer", async () => {
    const { id } = await made("out");
    await expired(id);
    await expect(
      as({ unavailable: true }).sayOf(id, mistake(ours)),
    ).rejects.toThrow(FgaUnavailable);
    expect((await row(id)).misdeliveryAt).toBeNull();
  });

  it("keeps who downloaded it and who confirmed, once they've left or changed their email", async () => {
    const transfer = await made("out");
    const { id } = transfer;
    await download(worker, transfer, theirs);
    await download(colleague, transfer, theirs);
    await worker.sayOf(id, report(theirs, "Not mine"));
    await olivia.sayOf(id, mistake(ours));
    await colleague.sayOf(id, deleted(theirs));
    const evidence = async () => {
      const seen = (await administrator.readTransfer(id))!;
      return {
        downloads: seen.downloads.map(({ by, at }) => ({ by, at })),
        reports: seen.reports,
        misdelivery: seen.misdelivery,
        copies: seen.copies,
        openers: await openersOf(id),
        answers: await db
          .selectFrom("transferCopyAnswers")
          .selectAll()
          .execute(),
      };
    };
    const before = await evidence();
    expect(before).toMatchObject({
      downloads: [{ by: person("Olga") }, { by: person("Oliver") }],
      reports: [{ by: person("Oliver"), answer: { by: testUser } }],
      misdelivery: { by: testUser },
      copies: [
        { person: person("Olga"), answer: { confirmed: true } },
        { person: person("Oliver"), answer: null },
      ],
      answers: [{ userEmail: person("Olga").email }],
    });

    // Olga leaves, and Oliver goes by another name and email.
    const renamed = {
      id: person("Oliver").id,
      name: "Oliver Price",
      email: "price@outside.example",
    };
    await receiveEmailChanged(db, {
      userId: renamed.id,
      from: person("Oliver").email,
      to: renamed.email,
      at: new Date().toISOString(),
    } as never);
    const left = them("Olga", {});
    expect(await left.listOwnCopies()).toEqual([]);
    expect(await left.sayOf(id, cannot(theirs))).toEqual(no("notPermitted"));
    expect(await evidence()).toEqual(before);

    // It's still him that's asked, and his answer is as who he is by then.
    const now = as({ user: renamed, grants: own });
    expect(await now.listOwnCopies()).toMatchObject([{ id }]);
    expect(await now.sayOf(id, deleted(theirs))).toEqual(yes);
    const after = await evidence();
    expect(after).toMatchObject({
      downloads: before.downloads,
      reports: before.reports,
      openers: before.openers,
      copies: [
        before.copies![0]!,
        { person: person("Oliver"), answer: { confirmed: true } },
      ],
    });
    expect(
      after.answers.map(({ userName, userEmail }) => [userName, userEmail]),
    ).toEqual(
      expect.arrayContaining([
        ["Olga", person("Olga").email],
        ["Oliver Price", renamed.email],
      ]),
    );
  });

  it("still asks someone who left before they could confirm", async () => {
    const transfer = await made("out");
    await download(colleague, transfer, theirs);
    await olivia.recall(transfer.id, {
      side: ours,
      reason: "wrong_file",
      note: "",
    });
    expect(await them("Olga", {}).sayOf(transfer.id, deleted(theirs))).toEqual(
      no("notPermitted"),
    );
    expect(await mistakesFor(olivia, transfer.id)).toBe("copies");
    expect(await mistakesFor(administrator, transfer.id)).toBe("copies");
  });
});

describe("possible mistakes, in To do", () => {
  it("has what waits for our side's answer, for the team and Administrators", async () => {
    const { id } = await made("out");
    expect(await mistakesFor(olivia, id)).toBeUndefined();
    await worker.sayOf(id, report(theirs));

    for (const files of [olivia, noah, administrator]) {
      expect(await mistakesFor(files, id)).toBe("answer");
    }
    expect(
      await mistakesFor(them("Pia", memberGrants("Portugal Payroll Team")), id),
    ).toBeUndefined();
    await olivia.sayOf(id, right(ours));
    expect(await mistakesFor(olivia, id)).toBeUndefined();
  });

  it("leaves out what waits for the other side, and new files that are Reported", async () => {
    const { id } = await made("in");
    expect((await olivia.readToDo()).newFiles.found).toBe(1);
    await olivia.sayOf(id, report(ours));

    const toDo = await olivia.readToDo();
    expect(toDo.newFiles.found).toBe(0);
    expect(toDo.mistakes.found).toBe(0);
    expect((await administrator.readToDo()).mistakes.found).toBe(0);
  });

  it("has a Misdelivery until everyone who downloaded it has confirmed", async () => {
    const transfer = await made("out");
    const { id } = transfer;
    await download(worker, transfer, theirs);
    await download(colleague, transfer, theirs);
    await olivia.recall(id, { side: ours, reason: "wrong_file", note: "" });

    const entry = async () =>
      (await olivia.readToDo()).mistakes.entries.find((each) => each.id === id);
    expect(await entry()).toMatchObject({
      asks: "copies",
      left: 2,
      cannotConfirm: 0,
      since: (await row(id)).misdeliveryAt,
    });
    await worker.sayOf(id, cannot(theirs));
    await colleague.sayOf(id, deleted(theirs));
    expect(await entry()).toMatchObject({ left: 1, cannotConfirm: 1 });
    expect(await mistakesFor(administrator, id)).toBe("copies");
    await worker.sayOf(id, deleted(theirs));
    expect(await entry()).toBeUndefined();
    expect(await mistakesFor(administrator, id)).toBeUndefined();
  });

  it("has none that nobody downloaded, and an Administrator has a Counterparty's too", async () => {
    const unread = await made("out");
    await olivia.recall(unread.id, {
      side: ours,
      reason: "wrong_file",
      note: "",
    });
    expect(await mistakesFor(administrator, unread.id)).toBeUndefined();

    const received = await made("in");
    await download(olivia, received, ours);
    await worker.recall(received.id, {
      side: theirs,
      reason: "wrong_file",
      note: "",
    });
    expect(await mistakesFor(administrator, received.id)).toBe("copies");
    expect(await mistakesFor(noah, received.id)).toBeUndefined();
  });

  it("no longer has a Reported one that's Erased, but still has copies to delete", async () => {
    const reported = await made("out");
    await worker.sayOf(reported.id, report(theirs, "Not mine"));
    const copied = await made("out");
    await download(worker, copied, theirs);
    await olivia.recall(copied.id, {
      side: ours,
      reason: "wrong_file",
      note: "",
    });
    for (const { id } of [reported, copied]) {
      await administrator.eraseTransfer(id, "Asked to");
    }

    for (const files of [olivia, administrator]) {
      expect(await mistakesFor(files, reported.id)).toBeUndefined();
      expect(await mistakesFor(files, copied.id)).toBe("copies");
    }
    expect(await olivia.readTransfer(reported.id)).toMatchObject({
      reported: false,
      answerable: false,
      markable: true,
    });
    expect(await olivia.sayOf(reported.id, right(ours))).toEqual(
      no("notReported"),
    );
    expect(await worker.sayOf(copied.id, deleted(theirs))).toEqual(yes);
  });

  it("is a badge of its own, in place of Available", async () => {
    const live = await made("out");
    await worker.sayOf(live.id, report(theirs));
    const over = await made("out");
    await expired(over.id);
    await worker.sayOf(over.id, report(theirs));

    const { entries } = await olivia.listEverything();
    expect(entries.map(({ shown }) => shown)).toEqual([
      ["expired", "reported"],
      ["reported"],
    ]);
    const found = async (status: "available" | "reported") =>
      (
        await olivia.listEverything({
          filters: { ...noFilters, statuses: [status] },
        })
      ).found;
    expect(await found("available")).toBe(0);
    expect(await found("reported")).toBe(2);
  });
});
