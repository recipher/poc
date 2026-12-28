// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { DownloadRefusal } from "../lib/downloads.ts";
import type { TransferSide, TransferStatus } from "../lib/transfers.ts";
import { available } from "../test/checked.ts";
import {
  administratorIn,
  filesDataOf,
  type FilesDataOptions,
  memberGrants,
  oliver,
  sent,
  testUser,
} from "../test/data.ts";
import { madeUp } from "../test/made-up.ts";
import { testStorage } from "../test/storage.ts";
import { readDownloads } from "./downloads.server.ts";
import type { FilesData } from "./files.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const bucket = await testStorage();

/** Storage that counts the links it signs. */
const signDownload = vi.fn(bucket.signDownload);
const storage = { ...bucket, signDownload };

const olivers: Grants = {
  [`worker:${oliver.counterparty.id}`]: ["can_view", "can_exchange_files"],
};
const person = {
  id: "auth0|oliver",
  name: "Oliver Bennett",
  email: "oliver@example.com",
};
const as = (options?: FilesDataOptions) => filesDataOf(db, storage, options);
const olivia = as();
const worker = as({ user: person, grants: olivers });

const from = { networkAddress: "203.0.113.7", browser: "Firefox/150" };

const ask = (files: FilesData, fileId: string, side: TransferSide) =>
  files.download({ fileId, side }, from);

/** The Downloads kept of a Transfer. */
const kept = (id: string) =>
  readDownloads(db, id, { side: "operations_team", administrator: true });

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  signDownload.mockClear();
  log = vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a Download", () => {
  it("hands over the file, and keeps who, when, as which side and from where", async () => {
    const { id, files } = await available(db, storage);
    const before = Date.now();

    const answer = await ask(olivia, files["payslip.pdf"]!, "operations_team");

    if (!answer.ok) throw new Error(answer.failure);
    const response = await fetch(answer.value);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      madeUp("payslip.pdf"),
    );
    expect(response.headers.get("content-disposition")).toContain(
      `attachment; filename="payslip.pdf"`,
    );
    const [download, ...others] = await kept(id);
    expect(others).toEqual([]);
    expect(download).toEqual({
      id: expect.any(String),
      fileId: files["payslip.pdf"],
      at: expect.any(Date),
      side: "operations_team",
      by: testUser,
      from,
    });
    expect(download!.at.getTime()).toBeGreaterThanOrEqual(before);
    expect(log).not.toHaveBeenCalled();
  });

  it("may be made by the Counterparty's people too, and as often as anyone likes", async () => {
    const { id, files } = await available(db, storage);

    for (const files_ of [worker, worker]) {
      expect(
        await ask(files_, files["payslip.pdf"]!, "counterparty"),
      ).toMatchObject({ ok: true });
    }

    expect(await kept(id)).toMatchObject([
      { side: "counterparty", by: person },
      { side: "counterparty", by: person },
    ]);
  });

  it("is kept as the side someone on both acted as", async () => {
    const { id, files } = await available(db, storage);
    const both = as({
      grants: { ...memberGrants("UK Payroll Team"), ...olivers },
    });

    await ask(both, files["payslip.pdf"]!, "counterparty");
    await ask(both, files["payslip.pdf"]!, "operations_team");

    expect((await kept(id)).map(({ side }) => side)).toEqual([
      "operations_team",
      "counterparty",
    ]);
  });

  it("has committed before its link is signed", async () => {
    const { id, files } = await available(db, storage);
    signDownload.mockImplementationOnce(async () => {
      // Another connection's view.
      const rows = await owner
        .selectFrom("downloads")
        .select("id")
        .where("fileId", "=", files["payslip.pdf"]!)
        .execute();
      return `${rows.length} kept`;
    });

    expect(await ask(olivia, files["payslip.pdf"]!, "operations_team")).toEqual(
      { ok: true, value: "1 kept" },
    );
    expect(await kept(id)).toHaveLength(1);
  });

  it("that can't be kept gives no link", async () => {
    const { files } = await available(db, storage);
    await owner.schema
      .alterTable("downloads")
      .renameTo("downloads_away")
      .execute();
    try {
      await expect(
        ask(olivia, files["payslip.pdf"]!, "operations_team"),
      ).rejects.toThrow();
    } finally {
      await owner.schema
        .alterTable("downloads_away")
        .renameTo("downloads")
        .execute();
    }

    expect(signDownload).not.toHaveBeenCalled();
  });
});

describe("a file isn't handed over", () => {
  /** Asks, and expects no link, nothing kept and a line in the log. */
  async function refused(
    files: FilesData,
    { id, fileId }: { id: string; fileId: string },
    side: TransferSide,
    failure: DownloadRefusal,
    userId = testUser.id,
  ) {
    expect(await ask(files, fileId, side)).toEqual({ ok: false, failure });
    expect(await kept(id)).toEqual([]);
    expect(signDownload).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([
      [`Refused a Download of file ${fileId} to User ${userId}: ${failure}`],
    ]);
  }

  /** An Available Transfer's id and its only file's. */
  async function one(parts?: Parameters<typeof available>[2]) {
    const { id, files } = await available(db, storage, parts);
    return { id, fileId: files["payslip.pdf"]! };
  }

  it.each<[string, FilesDataOptions, TransferSide]>([
    [
      "a member of another team",
      { grants: memberGrants("Portugal Payroll Team") },
      "operations_team",
    ],
    [
      "an Administrator in no team",
      { grants: administratorIn() },
      "operations_team",
    ],
    ["someone who has left every side", { grants: {} }, "counterparty"],
    ["our own staff, as the Counterparty", {}, "counterparty"],
    [
      "the Counterparty's people, as our staff",
      { grants: olivers },
      "operations_team",
    ],
  ])("to %s", async (_, options, side) => {
    await refused(as(options), await one(), side, "notPermitted");
  });

  it("when there's no such file", async () => {
    const { id } = await one();
    const fileId = "01KX0000000000000000000000";

    await refused(olivia, { id, fileId }, "operations_team", "notPermitted");
  });

  it("when its Transfer has no team, to our staff", async () => {
    const transfer = await one();
    await db
      .updateTable("transfers")
      .set({ legalEntityId: null })
      .where("id", "=", transfer.id)
      .execute();

    await refused(olivia, transfer, "operations_team", "notPermitted");
  });

  it.each<TransferStatus>(["recalled", "expired", "erased"])(
    "once its Transfer is %s, to either side",
    async (status) => {
      const transfer = await one();
      await db
        .updateTable("transfers")
        .set({ status })
        .where("id", "=", transfer.id)
        .execute();

      await refused(olivia, transfer, "operations_team", "unavailable");
      log.mockClear();
      await refused(worker, transfer, "counterparty", "unavailable", person.id);
    },
  );

  it.each<TransferStatus>(["checking", "refused"])(
    "while its Transfer is %s, which a Counterparty it's to isn't told",
    async (status) => {
      const transfer = await one();
      await db
        .updateTable("transfers")
        .set({ status, availableAt: null })
        .where("id", "=", transfer.id)
        .execute();

      await refused(olivia, transfer, "operations_team", "unavailable");
      log.mockClear();
      await refused(
        worker,
        transfer,
        "counterparty",
        "notPermitted",
        person.id,
      );
    },
  );

  it("after its last day in UK time, though nothing has made it Expired", async () => {
    const transfer = await one();
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2027-06-30" })
      .where("id", "=", transfer.id)
      .execute();

    // Midnight in the UK, which is on summer time.
    vi.useFakeTimers({
      now: new Date("2027-06-30T23:00:00Z"),
      toFake: ["Date"],
    });
    await refused(olivia, transfer, "operations_team", "unavailable");

    vi.setSystemTime(new Date("2027-06-30T22:59:00Z"));
    expect(await ask(olivia, transfer.fileId, "operations_team")).toMatchObject(
      { ok: true },
    );
  });

  it("when a recall gets there first", async () => {
    const transfer = await one();
    let asked: ReturnType<typeof ask>;
    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable("transfers")
        .set({ status: "recalled" })
        .where("id", "=", transfer.id)
        .execute();
      asked = ask(olivia, transfer.fileId, "operations_team");
      // Long enough to reach the row the recall holds.
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(await asked!).toEqual({ ok: false, failure: "unavailable" });
    expect(await kept(transfer.id)).toEqual([]);
  });

  it("nor refused, when FGA doesn't answer", async () => {
    const { id, fileId } = await one();

    await expect(
      ask(as({ unavailable: true }), fileId, "operations_team"),
    ).rejects.toThrow(FgaUnavailable);
    expect(await kept(id)).toEqual([]);
    expect(signDownload).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("Collected", () => {
  /** Whether each reads as Collected: the Transfer listed, and its files. */
  async function collected(id: string) {
    const { entries } = await olivia.listEverything();
    const transfer = await olivia.readTransfer(id);
    expect(transfer!.collected).toBe(
      entries.find((each) => each.id === id)!.shown.includes("collected"),
    );
    return {
      transfer: transfer!.collected,
      files: Object.fromEntries(
        transfer!.files.map(({ name, collectedAt }) => [name, collectedAt]),
      ),
    };
  }

  it.each<[string, boolean, TransferSide, TransferSide]>([
    ["sent", false, "operations_team", "counterparty"],
    ["received", true, "counterparty", "operations_team"],
  ])(
    "of one we %s counts only the side it's to",
    async (_, received, sender, receiver) => {
      const { id, files } = await available(db, storage, {
        received,
        holding: { "a.pdf": "payslip", "b.pdf": "other" },
      });
      const by = { operations_team: olivia, counterparty: worker };

      await ask(by[sender], files["a.pdf"]!, sender);
      expect(await collected(id)).toEqual({
        transfer: false,
        files: { "a.pdf": null, "b.pdf": null },
      });

      await ask(by[receiver], files["a.pdf"]!, receiver);
      const { at } = (await kept(id))[0]!;
      await ask(by[receiver], files["a.pdf"]!, receiver);
      expect(await collected(id)).toEqual({
        transfer: true,
        files: { "a.pdf": at, "b.pdf": null },
      });
    },
  );
});

describe("who sees a Transfer's Downloads", () => {
  /** One that each side has downloaded. */
  async function downloaded() {
    const { id, files } = await available(db, storage);
    await ask(olivia, files["payslip.pdf"]!, "operations_team");
    await ask(worker, files["payslip.pdf"]!, "counterparty");
    return id;
  }

  it("is our staff, with names, but no addresses", async () => {
    const id = await downloaded();

    expect((await olivia.readTransfer(id))!.downloads).toMatchObject([
      { by: person, side: "counterparty", from: null },
      { by: testUser, side: "operations_team", from: null },
    ]);
  });

  it.each([
    ["in no team", administratorGrants()],
    ["in its team", administratorIn("UK Payroll Team")],
  ])("is an Administrator %s, with addresses", async (_, grants) => {
    const id = await downloaded();

    expect((await as({ grants }).readTransfer(id))!.downloads).toMatchObject([
      { by: person, from },
      { by: testUser, from },
    ]);
  });

  it("is a Counterparty for its own people's alone, with no addresses", async () => {
    const id = await downloaded();

    const seen = await readDownloads(db, id, { side: "counterparty" });

    expect(seen).toMatchObject([{ by: person, from: null }]);
    expect(seen).toHaveLength(1);
  });
});

it("a Transfer's files are offered only to whoever may download them now", async () => {
  const { id } = await available(db, storage);
  const checking = await sent(olivia);
  const administrator = as({ grants: administratorGrants() });

  expect((await olivia.readTransfer(id))!.downloadable).toBe(true);
  expect((await administrator.readTransfer(id))!.downloadable).toBe(false);
  expect((await olivia.readTransfer(checking))!.downloadable).toBe(false);
});
