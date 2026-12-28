// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AskRequest } from "../lib/file-requests.ts";
import type { TransferDirection, TransferStatus } from "../lib/transfers.ts";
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
import { checkMessage, type Checks } from "./checks.server.ts";
import type { FilesData } from "./files.server.ts";
import { expireTransfers } from "./retention.server.ts";
import { scanResultsHandler } from "./scan-results.server.ts";
import { storedFiles } from "./stored-files.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const erasure = await testDb<DB>({ role: "files_erasure" });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();
const stored = storedFiles(storage.link);

const as = (options?: FilesDataOptions) =>
  filesDataOf(db, storage, { erasure, ...options });
const them = (name: string, grants: Grants) =>
  as({ user: person(name), grants });
const olivia = as();
const worker = them("Oliver", ownGrants("Oliver Bennett"));
const administrator = them("Alice", administratorGrants());

const tables = [
  "downloads",
  "transferOpeners",
  "transferReports",
  "transferCopyAnswers",
  "transferCopySettlements",
  "fileScans",
  "transferFiles",
  "transfers",
  "fileRequests",
  "history",
] as const;

beforeEach(async () => {
  for (const table of tables) await owner.deleteFrom(table).execute();
  await stored.delete(await keysIn(storage.link));
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/** Every column of every row of every table in the database, as text. */
async function everything() {
  const { rows: names } = await sql<{ name: string }>`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `.execute(owner);
  const held = await Promise.all(
    names.map(async ({ name }) => {
      const { rows } = await sql<{ held: string }>`
        select coalesce(jsonb_agg(to_jsonb(t)), '[]')::text as held
        from ${sql.table(name)} t
      `.execute(owner);
      return `${name}: ${rows[0]!.held}`;
    }),
  );
  return held.join("\n");
}

/** What each test's Transfer holds, all of which has to go. */
const secret = {
  title: "Secret title",
  message: "Secret message",
  holding: { "secret.pdf": "payslip", "secret-too.csv": "other" },
} as const;
const anythingSecret = /secret/i;
const why = "The Worker asked us to";

const yes = { ok: true, value: undefined };
const no = { ok: false, failure: "notPermitted" };
const already = { ok: false, failure: "alreadyErased" };

const transferRow = (id: string) =>
  owner
    .selectFrom("transfers")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
const fileRows = (id: string) =>
  owner
    .selectFrom("transferFiles")
    .selectAll()
    .where("transferId", "=", id)
    .orderBy("position")
    .execute();
const changesOf = (id: string) =>
  owner
    .selectFrom("history")
    .selectAll()
    .where("recordId", "=", id)
    .orderBy("version")
    .execute();

/** Sends the secret Transfer, one side to the other: who sent it, and it. */
async function send(direction: TransferDirection) {
  const by = direction === "out" ? olivia : worker;
  const id = await sent(by, {
    ...secret,
    ...(direction === "in" && {
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    }),
  });
  return { by, id };
}

/** Ends its Checking with every file clean. */
async function pass(id: string) {
  for (const name of Object.keys(secret.holding)) {
    await end(db, storage, id, "NO_THREATS_FOUND", name);
  }
}

/** One that stands at `status`, as Files itself brings it there. */
async function standing(
  status: Exclude<TransferStatus, "erased">,
  direction: TransferDirection = "out",
) {
  const { by, id } = await send(direction);
  if (status === "refused") {
    await end(db, storage, id, "THREATS_FOUND", "secret.pdf");
  } else if (status !== "checking") {
    await pass(id);
  }
  if (status === "recalled") {
    await by.recall(id, {
      side: direction === "out" ? "operations_team" : "counterparty",
      reason: "wrong_file",
      note: "Secret note",
    });
  }
  if (status === "expired") {
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2026-01-01" })
      .where("id", "=", id)
      .execute();
    await expireTransfers(job, new Date());
  }
  expect((await transferRow(id)).status).toBe(status);
  return id;
}

const download = (files: FilesData, fileId: string) =>
  files.download(
    {
      fileId,
      side: files === worker ? "counterparty" : "operations_team",
    },
    { networkAddress: "192.0.2.1", browser: "Firefox" },
  );

describe("who may erase", () => {
  it("an Administrator, whichever side sent it, in a team or not", async () => {
    for (const direction of ["out", "in"] as const) {
      const { id } = await send(direction);
      expect(await administrator.eraseTransfer(id, why)).toEqual(yes);
      expect((await transferRow(id)).status).toBe("erased");
    }
    const { id } = await send("out");
    expect(
      await them("Ada", administratorIn("UK Payroll Team")).eraseTransfer(
        id,
        why,
      ),
    ).toEqual(yes);
  });

  it("nobody else, its sender and every other side included", async () => {
    const transfers = [await standing("available"), await standing("expired")];
    const request = await closed();
    const before = await everything();

    for (const files of [
      olivia,
      worker,
      them("Noah", memberGrants("UK Payroll Team")),
      them("Paula", ownGrants("Acme Construction")),
      them("Pat", ownGrants("Northgate Payroll Services")),
      them("Lea", {}),
    ]) {
      for (const id of transfers) {
        expect(await files.eraseTransfer(id, why)).toEqual(no);
      }
      expect(await files.eraseFileRequestTitle(request, why)).toEqual(no);
    }

    expect(await everything()).toBe(before);
  });

  it("is offered to an Administrator alone, until it's Erased", async () => {
    const id = await standing("expired");
    expect(await olivia.readTransfer(id)).toMatchObject({ erasable: false });
    expect(await administrator.readTransfer(id)).toMatchObject({
      erasable: true,
    });

    await administrator.eraseTransfer(id, why);

    expect(await administrator.readTransfer(id)).toMatchObject({
      erasable: false,
    });
  });

  it("is never refused because FGA didn't answer", async () => {
    const id = await standing("available");

    await expect(
      as({ unavailable: true }).eraseTransfer(id, why),
    ).rejects.toThrow(FgaUnavailable);
    expect((await transferRow(id)).status).toBe("available");
  });

  it("answers no for one that isn't there", async () => {
    expect(await administrator.eraseTransfer(newId(), why)).toEqual(no);
    expect(await administrator.eraseFileRequestTitle(newId(), why)).toEqual(no);
  });
});

describe("erasing a Transfer", () => {
  it.each(
    (["out", "in"] as const).flatMap((direction) =>
      (
        ["checking", "available", "refused", "recalled", "expired"] as const
      ).map((status) => [status, direction] as const),
    ),
  )(
    "leaves nothing of what it held anywhere: %s, %s",
    async (status, direction) => {
      const id = await standing(status, direction);
      const hashes = (await fileRows(id)).map(({ sha256 }) => sha256!);
      const before = await everything();
      expect(before).toMatch(anythingSecret);
      for (const hash of hashes) expect(before).toContain(hash);

      expect(await administrator.eraseTransfer(id, why)).toEqual(yes);

      const after = await everything();
      expect(after).not.toMatch(anythingSecret);
      for (const hash of hashes) expect(after).not.toContain(hash);
      expect(await keysIn(storage.link)).toEqual([]);
      expect((await transferRow(id)).filesDeletedAt).toEqual(expect.any(Date));
    },
  );

  it.each(["out", "in"] as const)(
    "clears all that was written of a mistake, never who said what or when: %s",
    async (direction) => {
      const { id, by } = await send(direction);
      await pass(id);
      const [side, other] =
        direction === "out"
          ? (["operations_team", "counterparty"] as const)
          : (["counterparty", "operations_team"] as const);
      const to = direction === "out" ? worker : olivia;
      const [file] = await fileRows(id);
      expect(await download(to, file!.id)).toMatchObject({ ok: true });
      for (const [files, request] of [
        [to, { act: "report", side: other, note: "Secret report" }],
        [by, { act: "right", side, note: "Secret answer" }],
        [to, { act: "report", side: other, note: "Secret again" }],
      ] as const) {
        expect(await files.sayOf(id, request)).toEqual(yes);
      }
      // Ended before they answer, so that it's marked, with a note of its own.
      await db
        .updateTable("transfers")
        .set({ expiresOn: "2026-01-01" })
        .where("id", "=", id)
        .execute();
      await expireTransfers(job, new Date());
      for (const [files, request] of [
        [
          by,
          { act: "mistake", side, reason: "wrong_file", note: "Secret why" },
        ],
        [to, { act: "cannotConfirm", side: other, note: "Secret copy" }],
        [
          administrator,
          {
            act: "settle",
            personId: direction === "out" ? person("Oliver").id : testUser.id,
            note: "Secret settling",
          },
        ],
        [to, { act: "deleted", side: other }],
      ] as const) {
        expect(await files.sayOf(id, request)).toEqual(yes);
      }
      const said = async () => ({
        row: await transferRow(id),
        reports: await owner
          .selectFrom("transferReports")
          .selectAll()
          .orderBy("id")
          .execute(),
        answers: await owner
          .selectFrom("transferCopyAnswers")
          .selectAll()
          .orderBy("id")
          .execute(),
        settlements: await owner
          .selectFrom("transferCopySettlements")
          .selectAll()
          .execute(),
      });
      const before = await said();
      expect(before.row.misdeliveryNote).toBe("Secret why");
      expect(before.reports).toHaveLength(2);
      expect(before.answers).toHaveLength(2);
      expect(before.settlements).toHaveLength(1);

      expect(await administrator.eraseTransfer(id, why)).toEqual(yes);

      expect(await everything()).not.toMatch(anythingSecret);
      const after = await said();
      expect(after.row).toMatchObject({
        misdeliveryAt: before.row.misdeliveryAt,
        misdeliveryBy: before.row.misdeliveryBy,
        misdeliveryReason: "wrong_file",
      });
      expect(after.reports).toEqual(
        before.reports.map((each) => ({
          ...each,
          note: null,
          answerNote: null,
        })),
      );
      expect(after.answers).toEqual(
        before.answers.map((each) => ({ ...each, note: null })),
      );
      expect(after.settlements).toEqual(
        before.settlements.map((each) => ({ ...each, note: null })),
      );
    },
  );

  it("keeps the rest of its record: sides, File kinds, sizes, dates, Downloads and openers", async () => {
    const { id } = await send("out");
    await pass(id);
    const files = await fileRows(id);
    await download(worker, files[0]!.id);
    await download(olivia, files[1]!.id);
    await olivia.recall(id, {
      side: "operations_team",
      reason: "wrong_file",
      note: "Secret note",
    });
    const downloads = await owner
      .selectFrom("downloads")
      .selectAll()
      .orderBy("id")
      .execute();
    const openers = await owner
      .selectFrom("transferOpeners")
      .selectAll()
      .execute();
    const scans = await owner.selectFrom("fileScans").selectAll().execute();
    const row = await transferRow(id);
    const changes = await changesOf(id);
    expect(downloads).toHaveLength(2);
    expect(openers.length).toBeGreaterThan(0);

    await administrator.eraseTransfer(id, why);

    expect(await transferRow(id)).toEqual({
      ...row,
      version: row.version + 1,
      status: "erased",
      title: null,
      recallNote: null,
      eraseReason: why,
      erasedFrom: "recalled",
    });
    expect(await fileRows(id)).toEqual(
      files.map((file) => ({ ...file, name: null, sha256: null })),
    );
    expect(
      await owner.selectFrom("downloads").selectAll().orderBy("id").execute(),
    ).toEqual(downloads);
    expect(
      await owner.selectFrom("transferOpeners").selectAll().execute(),
    ).toEqual(openers);
    expect(await owner.selectFrom("fileScans").selectAll().execute()).toEqual(
      scans,
    );
    const [added, ...moves] = changes;
    const kept = added!.after as object;
    expect(await changesOf(id)).toEqual([
      {
        ...added,
        after: {
          ...kept,
          title: null,
          files: [
            { name: null, kind: "payslip" },
            { name: null, kind: "other" },
          ],
        },
      },
      ...moves,
      {
        id: expect.any(String) as string,
        recordKind: "transfer",
        recordId: id,
        version: row.version + 1,
        kind: "edited",
        author: { ...person("Alice") },
        at: expect.any(Date) as Date,
        before: { status: "recalled" },
        after: { status: "erased" },
        reason: null,
      },
    ]);
  });

  it("keeps why each file was Refused, and the malware's own name", async () => {
    const id = await standing("refused");

    await administrator.eraseTransfer(id, why);

    const refusal = { refusal: "infected", malware: "Eicar" };
    expect(await fileRows(id)).toMatchObject([
      { ...refusal, name: null },
      { refusal: null, name: null },
    ]);
    const [, refused] = await changesOf(id);
    const left = (first: object) => ({
      files: [
        { name: null, kind: "payslip", ...first },
        { name: null, kind: "other" },
      ],
    });
    expect(refused).toMatchObject({
      before: { status: "checking", ...left({}) },
      after: { status: "refused", ...left(refusal) },
    });
  });

  it("leaves every other record as it was", async () => {
    const other = await standing("recalled", "in");
    const request = await closed();
    const snapshot = async () => [
      await transferRow(other),
      await fileRows(other),
      await changesOf(other),
      await changesOf(request),
      await owner.selectFrom("fileRequests").selectAll().execute(),
    ];
    const before = await snapshot();
    const id = await standing("available");
    // A Change to another kind of record, by chance with the same id.
    await owner
      .updateTable("history")
      .set({ recordId: id })
      .where("recordId", "=", request)
      .execute();

    await administrator.eraseTransfer(id, why);

    await owner
      .updateTable("history")
      .set({ recordId: request })
      .where("recordId", "=", id)
      .where("recordKind", "=", "file_request")
      .execute();
    expect(await snapshot()).toEqual(before);
  });

  it("happens once, and is final", async () => {
    const id = await standing("available");
    const both = await Promise.all([
      administrator.eraseTransfer(id, why),
      administrator.eraseTransfer(id, "Another reason"),
    ]);

    expect(both).toContainEqual(yes);
    expect(both).toContainEqual(already);
    expect(await administrator.eraseTransfer(id, why)).toEqual(already);
    expect(await changesOf(id)).toHaveLength(3);
    expect(
      await olivia.recall(id, {
        side: "operations_team",
        reason: "wrong_file",
        note: "",
      }),
    ).toEqual({ ok: false, failure: "finished" });
  });

  it("goes whole or not at all", async () => {
    const id = await standing("available");
    // Its next Change's place is taken, so adding it fails.
    await owner
      .insertInto("history")
      .values({
        id: newId(),
        recordKind: "transfer",
        recordId: id,
        version: (await transferRow(id)).version + 1,
        kind: "edited",
        author: JSON.stringify(testUser),
        after: "{}",
      })
      .execute();
    const before = await everything();

    await expect(administrator.eraseTransfer(id, why)).rejects.toThrow();

    expect(await everything()).toBe(before);
    expect(await keysIn(storage.link)).toHaveLength(2);
  });

  it("leaves nothing behind when a scan, a recall or a Download comes at the same time", async () => {
    for (let i = 0; i < 4; i++) {
      const id = await standing("available");
      const checking = (await send("out")).id;
      const [file] = await fileRows(id);
      const [scanned] = await fileRows(checking);
      await Promise.all([
        administrator.eraseTransfer(id, why),
        administrator.eraseTransfer(checking, why),
        olivia.recall(id, {
          side: "operations_team",
          reason: "wrong_file",
          note: "Secret note",
        }),
        download(worker, file!.id),
        end(db, storage, checking, "THREATS_FOUND", scanned!.name!).catch(
          () => {
            // The file, or its name, went first: the queue tries again.
          },
        ),
      ]);

      expect(await everything()).not.toMatch(anythingSecret);
      expect(await keysIn(storage.link)).toEqual([]);
      for (const each of [id, checking]) {
        expect((await transferRow(each)).status).toBe("erased");
      }
    }
  });

  it("can still be given to a team, which brings nothing back", async () => {
    const id = await sent(olivia, {
      ...secret,
      recipient: {
        operationsTeamId: teamId("UK Payroll Team"),
        counterparty: counterparty("Hannah Price"),
      },
    });
    await administrator.eraseTransfer(id, why);

    expect(
      await administrator.giveTeam(id, teamId("Portugal Payroll Team")),
    ).toEqual(yes);

    expect(await everything()).not.toMatch(anythingSecret);
    expect(
      (await administrator.readTransfer(id))!.changes.map(({ after }) => after),
    ).toMatchObject([
      { operationsTeamId: teamId("Portugal Payroll Team") },
      { status: "erased" },
      { title: null },
    ]);
  });
});

describe("deleting an Erased one's files", () => {
  const down = {
    delete: async () => {
      throw new Error("Storage is down");
    },
  };

  it("is tried again by the check it asked for, if it fails", async () => {
    const id = await standing("available");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const schedule = vi.fn<Checks["schedule"]>(async () => {});
    const failing = as({
      user: person("Alice"),
      grants: administratorGrants(),
      stored: down,
      checks: { schedule },
    });

    expect(await failing.eraseTransfer(id, why)).toEqual(yes);

    expect(error).toHaveBeenCalledOnce();
    expect(schedule.mock.calls).toEqual([[id, 60 * 1000]]);
    expect(await everything()).not.toMatch(anythingSecret);
    expect(await keysIn(storage.link)).toHaveLength(2);

    await scanResultsHandler({
      db,
      files: stored,
      lister: { usersOf: async () => [] },
      checks: { schedule: async () => {} },
      scanAgain: async () => {},
      publisher: memoryPublisher(),
    })(checkMessage(id));
    expect(await keysIn(storage.link)).toEqual([]);
  });
});

describe("what an Administrator gets by erasing", () => {
  it("is never the files or the message, before or after", async () => {
    const id = await standing("available");
    const [file] = await fileRows(id);
    expect(await download(administrator, file!.id)).toEqual(no);

    // Nothing but that it was done.
    expect(await administrator.eraseTransfer(id, why)).toEqual(yes);

    expect(await download(administrator, file!.id)).toEqual(no);
    for (const files of [olivia, worker]) {
      expect(await download(files, file!.id)).toEqual({
        ok: false,
        failure: "unavailable",
      });
    }
    expect(await administrator.readTransfer(id)).toMatchObject({
      message: null,
      downloadable: false,
      opens: false,
    });
  });
});

describe("what each side sees of an Erased one", () => {
  const seenByWorker = async (direction: TransferDirection, id: string) =>
    (await worker.listOwnTransfers(direction)).transfers.find(
      (each) => each.id === id,
    );

  it.each(["out", "in"] as const)(
    "both that it was Erased, and only our staff why: %s",
    async (direction) => {
      const id = await standing("available", direction);
      await administrator.eraseTransfer(id, why);

      for (const files of [olivia, administrator]) {
        expect(await files.readTransfer(id)).toMatchObject({
          status: "erased",
          title: null,
          message: null,
          eraseReason: why,
          files: [
            { kind: "payslip", name: null },
            { kind: "other", name: null },
          ],
          changes: [
            { by: { name: "Alice" }, after: { status: "erased" } },
            { after: { status: "available" } },
            { kind: "added" },
          ],
        });
        expect(
          (await files.listEverything()).entries.find((each) => each.id === id),
        ).toMatchObject({ shown: ["erased"], title: null });
      }

      const theirs = await seenByWorker(direction, id);
      expect(theirs).toMatchObject({
        status: "erased",
        title: null,
        message: null,
        downloadable: false,
        recallable: false,
        files: [
          { kind: "payslip", name: null },
          { kind: "other", name: null },
        ],
        moves: [{ status: "available" }, { status: "erased" }],
      });
      const told = JSON.stringify([
        theirs,
        await worker.readTransfer(id),
        await worker.listEverything(),
      ]);
      expect(told).not.toContain(why);
      expect(told).not.toContain("Alice");
    },
  );

  it("keeps the sizes for the side that sent it, and for Administrators", async () => {
    const out = await standing("available", "out");
    const received = await standing("available", "in");
    for (const id of [out, received])
      await administrator.eraseTransfer(id, why);
    const sizes = [expect.any(Number), expect.any(Number)];
    const sizesOf = (transfer?: { files: { size: number | null }[] }) =>
      transfer!.files.map(({ size }) => size);

    for (const id of [out, received]) {
      expect(sizesOf(await administrator.readTransfer(id))).toEqual(sizes);
    }
    expect(sizesOf(await olivia.readTransfer(out))).toEqual(sizes);
    expect(sizesOf(await seenByWorker("in", received))).toEqual(sizes);
  });

  it("tells our members of one they had seen Refused, and never its Counterparty", async () => {
    const received = await standing("refused", "in");
    const out = await standing("refused", "out");
    expect(await olivia.readTransfer(received)).toBeDefined();

    for (const id of [received, out])
      await administrator.eraseTransfer(id, why);

    expect(await olivia.readTransfer(received)).toMatchObject({
      status: "erased",
      eraseReason: why,
    });
    expect(
      (await olivia.listEverything()).entries.map(({ id }) => id).sort(),
    ).toEqual([received, out].sort());
    expect(await seenByWorker("in", received)).toMatchObject({
      status: "erased",
    });
    expect(await seenByWorker("out", out)).toBeUndefined();
  });

  it("never tells a receiving side of one that ended while Checking", async () => {
    const out = (await send("out")).id;
    const received = (await send("in")).id;
    const recalled = (await send("in")).id;
    await worker.recall(recalled, {
      side: "counterparty",
      reason: "wrong_file",
      note: "",
    });

    for (const id of [out, received, recalled]) {
      await administrator.eraseTransfer(id, why);
    }

    expect(await seenByWorker("out", out)).toBeUndefined();
    for (const id of [received, recalled]) {
      expect(await olivia.readTransfer(id)).toBeUndefined();
      expect(await seenByWorker("in", id)).toMatchObject({ status: "erased" });
    }
    expect((await olivia.listEverything()).entries.map(({ id }) => id)).toEqual(
      [out],
    );
  });

  it("still keeps from our members why a Counterparty had recalled it", async () => {
    const id = await standing("recalled", "in");
    await administrator.eraseTransfer(id, why);

    expect((await olivia.readTransfer(id))!.recall).toBeNull();
    const recall = { reason: "wrong_file", note: null };
    expect((await administrator.readTransfer(id))!.recall).toEqual(recall);
    expect((await seenByWorker("in", id))!.recall).toEqual(recall);
  });
});

const wanted: AskRequest = {
  ...oliver,
  title: "Secret request",
  kinds: ["payslip"],
  dueOn: "2099-01-31",
};

/** A File request once titled two ways, then closed. */
async function closed(closeAs: "completed" | "cancelled" = "completed") {
  const id = await asked(olivia, wanted);
  const { kinds, dueOn } = wanted;
  await olivia.editFileRequest(id, { title: "Secret again", kinds, dueOn });
  await olivia.closeFileRequest(id, closeAs);
  return id;
}

describe("erasing a File request's title", () => {
  const requestRow = (id: string) =>
    owner
      .selectFrom("fileRequests")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();

  it.each(["completed", "cancelled"] as const)(
    "leaves neither it nor any it had, and all else as it was: %s",
    async (closeAs) => {
      const id = await closed(closeAs);
      const row = await requestRow(id);
      const [added, edited, ...rest] = await changesOf(id);
      expect(await everything()).toMatch(anythingSecret);

      expect(await administrator.eraseFileRequestTitle(id, why)).toEqual(yes);

      expect(await everything()).not.toMatch(anythingSecret);
      expect(await requestRow(id)).toEqual({
        ...row,
        version: row.version + 1,
        title: null,
        eraseReason: why,
      });
      expect(row.status).toBe(closeAs);
      expect(await changesOf(id)).toEqual([
        { ...added, after: { ...(added!.after as object), title: null } },
        { ...edited, before: { title: null }, after: { title: null } },
        ...rest,
        expect.objectContaining({
          version: row.version + 1,
          author: person("Alice"),
          before: { titleErased: false },
          after: { titleErased: true },
          reason: null,
        }),
      ]);
    },
  );

  it("is offered to an Administrator once it's closed, and then never again", async () => {
    const id = await asked(olivia, wanted);
    const erasable = async (files: FilesData) =>
      (await files.readFileRequest(id))!.erasable;
    expect(await erasable(administrator)).toBe(false);
    expect(await administrator.eraseFileRequestTitle(id, why)).toEqual({
      ok: false,
      failure: "stillOpen",
    });
    expect((await requestRow(id)).title).toBe("Secret request");

    await olivia.closeFileRequest(id, "cancelled");
    expect(await erasable(administrator)).toBe(true);
    expect(await erasable(olivia)).toBe(false);

    await administrator.eraseFileRequestTitle(id, why);
    expect(await erasable(administrator)).toBe(false);
    expect(await administrator.eraseFileRequestTitle(id, why)).toEqual(already);
  });

  it("tells our staff why, and shows it by nothing on its answers", async () => {
    const id = await asked(olivia, wanted);
    const answer = await available(db, storage, {
      as: worker,
      recipient: { fileRequestId: id },
      title: "My payslip",
    });
    await olivia.closeFileRequest(id, "completed");
    await administrator.eraseFileRequestTitle(id, why);

    for (const files of [olivia, administrator]) {
      expect(await files.readFileRequest(id)).toMatchObject({
        title: null,
        eraseReason: why,
        status: "completed",
        // Its own to erase.
        answers: [{ title: "My payslip" }],
      });
      expect((await files.readTransfer(answer.id))!.fileRequest).toEqual({
        id,
        title: null,
      });
      expect(
        (await files.listEverything()).entries.map(({ title }) => title),
      ).toContain(null);
      expect((await files.listEverything({ words: "secret" })).found).toBe(0);
    }
  });
});

describe("a Refused Transfer", () => {
  it("loses its message at once, and keeps its title and file names", async () => {
    const id = await standing("refused");

    expect(await transferRow(id)).toMatchObject({
      status: "refused",
      title: "Secret title",
      message: null,
    });
    expect(await everything()).not.toContain("Secret message");
    expect(await fileRows(id)).toMatchObject([
      { name: "secret.pdf" },
      { name: "secret-too.csv" },
    ]);
  });
});
