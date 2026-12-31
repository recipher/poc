// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { guardDutyMessage } from "../../scanner/guardduty-message.ts";
import type { RecallRequest } from "../lib/recalling.ts";
import type { TransferSide } from "../lib/transfers.ts";
import { available, end } from "../test/checked.ts";
import {
  administratorIn,
  counterparty,
  fakeLister,
  filesDataOf,
  type FilesDataOptions,
  legalEntityId,
  memberGrants,
  oliver,
  ownGrants,
  person,
  sent,
  testUser,
} from "../test/data.ts";
import { keysIn, testStorage } from "../test/storage.ts";
import { checkMessage, type Checks } from "./checks.server.ts";
import type { FilesData } from "./files.server.ts";
import { scanResultsHandler } from "./scan-results.server.ts";
import { storedFiles } from "./stored-files.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const storage = await testStorage();

const as = (options?: FilesDataOptions) => filesDataOf(db, storage, options);
const them = (name: string, grants: Grants) =>
  as({ user: person(name), grants });
const olivia = as();
const noah = them("Noah", memberGrants("UK Payroll Team"));
const worker = them("Oliver", ownGrants("Oliver Bennett"));
const administrator = them("Alice", administratorGrants());

/** What each test's Transfer holds: nothing here may reach who it was to. */
const secret = {
  title: "Secret title",
  message: "Secret message",
  holding: { "secret.pdf": "payslip", "secret-too.csv": "other" },
} as const;
const toUs = {
  recipient: {
    from: counterparty("Oliver Bennett"),
    legalEntityId: oliver.legalEntityId,
  },
};
const why = { reason: "wrong_recipient", note: "Secret note" } as const;

const ours: RecallRequest = { side: "operations_team", ...why };
const theirs: RecallRequest = { side: "counterparty", ...why };
const no = { ok: false, failure: "notPermitted" };
const recalled = { ok: true, value: undefined };

const statusOf = async (id: string) =>
  (await administrator.readTransfer(id))!.status;

/** Which of the Transfer's files are in the bucket. */
async function held(id: string) {
  const keys = await keysIn(storage.link);
  const files = await db
    .selectFrom("transferFiles")
    .select(["name", "storageKey"])
    .where("transferId", "=", id)
    .orderBy("position")
    .execute();
  return files.flatMap(({ name, storageKey }) =>
    keys.includes(storageKey) ? [name] : [],
  );
}

const download = (files: FilesData, fileId: string, side: TransferSide) =>
  files.download({ fileId, side }, { networkAddress: null, browser: null });

/** All that Files' data tells someone of the Transfer `id`, as text. */
async function told(files: FilesData, id: string) {
  const { entries } = await files.listEverything();
  const lists = [
    entries,
    (await files.listOwnTransfers("out")).transfers,
    (await files.listOwnTransfers("in")).transfers,
  ].map((listed: { id: string }[]) => listed.filter((each) => each.id === id));
  return JSON.stringify([lists, await files.readTransfer(id)]);
}

const nothing = JSON.stringify([[[], [], []], undefined]);
const anythingSecret = /secret|wrong_recipient/i;

/** The queue's handler, for a message that comes later. */
const handler = (stored = storedFiles(storage.link)) =>
  scanResultsHandler({
    db,
    files: stored,
    lister: fakeLister(),
    checks: { schedule: async () => {} },
    scanAgain: async () => {},
    publisher: memoryPublisher(),
    now: () => new Date(Date.now() + 5 * 60 * 1000),
  });

afterEach(() => vi.restoreAllMocks());

describe("who may recall", () => {
  it.each([
    ["whoever sent it", olivia],
    ["another member of its team", noah],
    ["an Administrator in no team", administrator],
  ])("what our side sent: %s", async (_who, files) => {
    const id = await sent(olivia);

    expect(await files.recall(id, ours)).toEqual(recalled);
    expect(await statusOf(id)).toBe("recalled");
  });

  it("what a Counterparty sent: anyone of its own people", async () => {
    const id = await sent(worker, toUs);
    const colleague = them("Olga", ownGrants("Oliver Bennett"));

    expect(await colleague.recall(id, theirs)).toEqual(recalled);
    expect(await statusOf(id)).toBe("recalled");
  });

  it("never the receiving side, nor anyone on neither, as either side", async () => {
    const out = await available(db, storage);
    const received = await available(db, storage, { as: worker, ...toUs });
    const others = [
      them("Pia", memberGrants("Portugal Payroll Team")),
      them("Paula", ownGrants("Acme Construction")),
      them("Lea", {}),
    ];
    const asked = [
      ...[worker, ...others].map((files) => [files, out.id] as const),
      ...[olivia, administrator, ...others].map(
        (files) => [files, received.id] as const,
      ),
    ];

    for (const [files, id] of asked) {
      expect(await files.recall(id, ours)).toEqual(no);
      expect(await files.recall(id, theirs)).toEqual(no);
    }
    expect(await olivia.recall("nothing", ours)).toEqual(no);
    expect(await statusOf(out.id)).toBe("available");
    expect(await statusOf(received.id)).toBe("available");
  });

  it("someone on both sides, only as the side that sent it", async () => {
    const both = them("Both", {
      ...memberGrants("UK Payroll Team"),
      ...ownGrants("Oliver Bennett"),
    });
    const id = await sent(both);

    expect(await both.recall(id, theirs)).toEqual(no);
    expect(await both.recall(id, ours)).toEqual(recalled);
  });

  it("an Administrator, when its Legal Entity has no team now", async () => {
    const id = await sent(olivia);
    const team = (operationsTeamId: string | null) =>
      owner
        .updateTable("legalEntityCopies")
        .set({ operationsTeamId })
        .where("id", "=", oliver.legalEntityId)
        .returning("operationsTeamId")
        .execute();
    const { operationsTeamId } = await db
      .selectFrom("legalEntityCopies")
      .select("operationsTeamId")
      .where("id", "=", legalEntityId("Acme Construction Ltd"))
      .executeTakeFirstOrThrow();
    await team(null);
    try {
      expect(await olivia.recall(id, ours)).toEqual(no);
      expect(await administrator.readTransfer(id)).toMatchObject({
        recallable: true,
      });
      expect(await administrator.recall(id, ours)).toEqual(recalled);
    } finally {
      await team(operationsTeamId);
    }
  });

  it("is never refused because FGA didn't answer", async () => {
    const id = await sent(olivia);

    await expect(as({ unavailable: true }).recall(id, ours)).rejects.toThrow(
      FgaUnavailable,
    );
    expect(await statusOf(id)).toBe("checking");
  });
});

describe("a recall", () => {
  it("deletes the files and message at once, and stops Downloads", async () => {
    const { id, files } = await available(db, storage, secret);
    expect(await held(id)).toEqual(["secret.pdf", "secret-too.csv"]);
    vi.spyOn(console, "info").mockImplementation(() => {});

    await olivia.recall(id, ours);

    expect(await held(id)).toEqual([]);
    const row = await db
      .selectFrom("transfers")
      .select(["message", "filesDeletedAt"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ message: null, filesDeletedAt: expect.any(Date) });
    const fileId = files["secret.pdf"]!;
    const over = { ok: false, failure: "unavailable" };
    expect(await download(olivia, fileId, "operations_team")).toEqual(over);
    expect(await download(worker, fileId, "counterparty")).toEqual(over);
  });

  it("tells its sending side and Administrators why, and who did it", async () => {
    const { id } = await available(db, storage, secret);
    await administrator.recall(id, ours);

    for (const files of [olivia, administrator]) {
      const transfer = await files.readTransfer(id);
      expect(transfer).toMatchObject({
        title: "Secret title",
        status: "recalled",
        recall: why,
        recallable: false,
        files: [{ name: "secret.pdf" }, { name: "secret-too.csv" }],
        changes: [
          { by: { name: "Alice" }, after: { status: "recalled" } },
          {},
          {},
        ],
      });
    }
    const kept = await db
      .selectFrom("history")
      .selectAll()
      .where("recordId", "=", id)
      .execute();
    expect(JSON.stringify(kept)).not.toMatch(/secret note|wrong_recipient/i);
  });

  it("needs no note", async () => {
    const id = await sent(olivia);
    await olivia.recall(id, {
      side: "operations_team",
      reason: "no_longer_needed",
      note: "",
    });

    expect(await olivia.readTransfer(id)).toMatchObject({
      recall: { reason: "no_longer_needed", note: null },
    });
  });

  it("keeps everyone who could open it, at each moment", async () => {
    const { id } = await available(db, storage);
    const { id: worker_ } = oliver.counterparty;
    await as({
      openers: { [`worker:${worker_}`]: ["Oliver@New.example"] },
    }).recall(id, ours);

    const openers = await db
      .selectFrom("transferOpeners")
      .select(["version", "side", "email"])
      .where("transferId", "=", id)
      .orderBy("side")
      .execute();
    // The scanner's own lister, in these tests, lists nobody.
    expect(openers).toEqual([
      { version: 3, side: "counterparty", email: "oliver@new.example" },
      { version: 3, side: "operations_team", email: "pat@provider.example" },
    ]);
  });

  it("is refused once it's Refused, Expired, Erased or Recalled already", async () => {
    const over = { ok: false, failure: "finished" };
    const refused = await sent(olivia);
    await end(db, storage, refused, "THREATS_FOUND", "payslip.pdf");
    expect(await olivia.recall(refused, ours)).toEqual(over);

    for (const status of ["expired", "erased"] as const) {
      const id = await sent(olivia);
      await db
        .updateTable("transfers")
        .set({ status })
        .where("id", "=", id)
        .execute();
      expect(await olivia.recall(id, ours)).toEqual(over);
    }

    const id = await sent(olivia);
    const both = await Promise.all([
      olivia.recall(id, ours),
      noah.recall(id, { ...ours, reason: "wrong_file" }),
    ]);
    expect(both.filter(({ ok }) => ok)).toHaveLength(1);
    expect((await olivia.readTransfer(id))!.changes).toHaveLength(2);
  });
});

describe("one recalled while Checking", () => {
  it.each([
    ["ours, by its Counterparty", olivia, ours, {}, worker],
    ["a Counterparty's, by our members", worker, theirs, toUs, olivia],
  ])("is never learned of: %s", async (_which, by, request, to, receiver) => {
    const id = await sent(by, { ...secret, ...to });
    expect(await told(receiver, id)).toBe(nothing);

    await by.recall(id, request);

    expect(await told(receiver, id)).toBe(nothing);
    expect(await told(by, id)).toContain("Secret title");
    expect(await held(id)).toEqual([]);

    // Even asked for by a file's id, it's what someone with no access hears.
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { id: fileId } = await db
      .selectFrom("transferFiles")
      .select("id")
      .where("transferId", "=", id)
      .limit(1)
      .executeTakeFirstOrThrow();
    const side =
      request.side === "counterparty" ? "operations_team" : "counterparty";
    expect(await download(receiver, fileId, side)).toEqual(no);
  });

  it.each(["NO_THREATS_FOUND", "THREATS_FOUND"] as const)(
    "isn't changed by a late scan result: %s",
    async (status) => {
      const id = await sent(olivia, secret);
      const { storageKey: key } = await db
        .selectFrom("transferFiles")
        .select("storageKey")
        .where("transferId", "=", id)
        .limit(1)
        .executeTakeFirstOrThrow();
      await olivia.recall(id, ours);
      const before = await olivia.readTransfer(id);

      const handle = handler();
      await handle(
        guardDutyMessage(
          { bucket: storage.link.bucket, key },
          { status, malware: "Eicar" },
        ),
      );
      await handle(checkMessage(id));

      expect(await olivia.readTransfer(id)).toEqual(before);
      expect(await told(worker, id)).toBe(nothing);
    },
  );

  it("is Recalled or Available, never both, when the two race", async () => {
    for (let i = 0; i < 5; i++) {
      const id = await sent(olivia);
      const [answer] = await Promise.all([
        olivia.recall(id, ours),
        end(db, storage, id, "NO_THREATS_FOUND", "payslip.pdf").catch(() => {
          // The file went while Files read it: the queue tries again.
        }),
      ]);

      expect(answer).toEqual(recalled);
      expect(await statusOf(id)).toBe("recalled");
      expect(await held(id)).toEqual([]);
    }
  });
});

describe("one recalled once it was Available", () => {
  it("leaves its Counterparty when, its File kinds and their own Downloads", async () => {
    const { id, files } = await available(db, storage, secret);
    await download(worker, files["secret.pdf"]!, "counterparty");
    await download(olivia, files["secret.pdf"]!, "operations_team");

    await olivia.recall(id, ours);

    const { transfers } = await worker.listOwnTransfers("out");
    expect(transfers.find((each) => each.id === id)).toMatchObject({
      status: "recalled",
      title: null,
      message: null,
      recall: null,
      recallable: false,
      files: [
        { kind: "payslip", name: null, size: null },
        { kind: "other", name: null, size: null },
      ],
      downloads: [{ fileId: files["secret.pdf"], by: "Oliver" }],
      moves: [
        { status: "available" },
        { status: "recalled", at: expect.any(Date) as Date },
      ],
    });
    const all = await told(worker, id);
    expect(all).not.toMatch(anythingSecret);
    expect(all).not.toContain(testUser.name);
  });

  it("leaves our own members the same, in History too", async () => {
    const { id, files } = await available(db, storage, {
      as: worker,
      ...secret,
      ...toUs,
    });
    await download(olivia, files["secret.pdf"]!, "operations_team");
    await download(worker, files["secret.pdf"]!, "counterparty");
    expect(await told(olivia, id)).toMatch(anythingSecret);

    await worker.recall(id, theirs);

    for (const member of [olivia, noah]) {
      expect(await told(member, id)).not.toMatch(anythingSecret);
      expect(await member.readTransfer(id)).toMatchObject({
        status: "recalled",
        title: null,
        message: null,
        recall: null,
        recallable: false,
        files: [
          { kind: "payslip", name: null, size: null },
          { kind: "other", name: null, size: null },
        ],
        downloads: [{ side: "operations_team", by: testUser }],
        changes: [
          { after: { status: "recalled" }, at: expect.any(Date) as Date },
          { after: { status: "available" } },
          { kind: "added", after: { status: "checking" } },
        ],
      });
    }
  });

  it("is still whole for an Administrator, even one in the team, and for who sent it", async () => {
    const { id } = await available(db, storage, {
      as: worker,
      ...secret,
      ...toUs,
    });
    await worker.recall(id, theirs);

    for (const files of [
      administrator,
      them("Ada", administratorIn("UK Payroll Team")),
    ]) {
      const { entries } = await files.listEverything();
      expect(entries.find((each) => each.id === id)!.title).toBe(
        "Secret title",
      );
      expect(await files.readTransfer(id)).toMatchObject({
        title: "Secret title",
        message: null,
        recall: why,
        recallable: false,
        files: [{ name: "secret.pdf" }, { name: "secret-too.csv" }],
        changes: [{}, {}, { after: { title: "Secret title" } }],
      });
    }
    const { transfers } = await worker.listOwnTransfers("in");
    expect(transfers.find((each) => each.id === id)).toMatchObject({
      title: "Secret title",
      recall: why,
    });
  });
});

describe("deleting the files", () => {
  const down = {
    delete: async () => {
      throw new Error("Storage is down");
    },
  };

  it("is tried again by the check it asked for, if it fails", async () => {
    const { id } = await available(db, storage);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const schedule = vi.fn<Checks["schedule"]>(async () => {});

    expect(
      await as({ stored: down, checks: { schedule } }).recall(id, ours),
    ).toEqual(recalled);

    expect(error).toHaveBeenCalledOnce();
    expect(await statusOf(id)).toBe("recalled");
    expect(await held(id)).toEqual(["payslip.pdf"]);
    expect(schedule.mock.calls).toEqual([[id, 60 * 1000]]);

    // The queue tries it until storage answers.
    await expect(
      handler({ ...storedFiles(storage.link), ...down })(checkMessage(id)),
    ).rejects.toThrow("Storage is down");
    await handler()(checkMessage(id));
    expect(await held(id)).toEqual([]);
  });

  it("goes ahead, as the recall does, when no check can be asked for", async () => {
    const { id } = await available(db, storage);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const schedule = async () => {
      throw new Error("The queue is down");
    };

    expect(await as({ checks: { schedule } }).recall(id, ours)).toEqual(
      recalled,
    );

    expect(error).toHaveBeenCalledOnce();
    expect(await held(id)).toEqual([]);
  });
});
