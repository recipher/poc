// @vitest-environment node
import { testDb } from "@poc/db/testing";
import {
  detailSchemas,
  type FilesEvent,
  filesReminderDetailTypes,
} from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { MistakeRequest } from "../lib/mistakes.ts";
import type { TransferDirection, TransferSide } from "../lib/transfers.ts";
import { available, end } from "../test/checked.ts";
import {
  asked,
  counterparty,
  fakeLister,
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
import { testStorage } from "../test/storage.ts";
import type { FilesData } from "./files.server.ts";
import { receiveEmailChanged, recordUse } from "./people.server.ts";
import {
  lateBy,
  remindOfCopiesLeft,
  remindOfExpiring,
  remindOfOverdueRequests,
  remindOfReports,
  remindOfRequestsDueSoon,
} from "./reminders.server.ts";
import { expireTransfers } from "./retention.server.ts";

// ADR 0116's second table: when each reminder goes, to whom, and unless what.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const erasure = await testDb<DB>({ role: "files_erasure" });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();
/** Every reminder since the first test. */
const everything: FilesEvent[] = [];

/** Whom FGA lists on each side: olivia and noah, and Oliver and Olga. */
const openers = {
  [`operations_team:${teamId("UK Payroll Team")}`]: [
    testUser.email,
    person("Noah").email,
  ],
  [`worker:${oliver.counterparty.id}`]: [
    person("Oliver").email,
    person("Olga").email,
  ],
};
const as = (options?: FilesDataOptions) =>
  filesDataOf(db, storage, { erasure, openers, ...options });
const them = (name: string, grants: Grants) =>
  as({ user: person(name), grants });
const olivia = as();
const noah = them("Noah", memberGrants("UK Payroll Team"));
const worker = them("Oliver", ownGrants("Oliver Bennett"));
const colleague = them("Olga", ownGrants("Oliver Bennett"));
/** Someone who was one of Oliver's people, and isn't now. */
const gone = them("Lee", ownGrants("Oliver Bennett"));
const administrator = them("Alice", administratorGrants());

const ours = "operations_team" as const;
const theirs = "counterparty" as const;
const yes = { ok: true, value: undefined };

const at = (moment: string) => new Date(moment);
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const after = (moment: Date, ms: number) => new Date(moment.getTime() + ms);

beforeEach(async () => {
  for (const table of [
    "outbox",
    "downloads",
    "transferOpeners",
    "transferReports",
    "transferCopyAnswers",
    "transferCopySettlements",
    "transferFiles",
    "transfers",
    "fileRequests",
    "people",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
});
afterEach(() => vi.useRealTimers());

/** Has `act` happen at `moment`, by Files' own clock. */
async function on<T>(moment: string, act: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"], now: at(moment) });
  try {
    return await act();
  } finally {
    vi.useRealTimers();
  }
}

/** Takes every reminder that's due at `now`: what it announced. */
async function reminded(now: Date, lister = fakeLister(openers)) {
  await owner.deleteFrom("outbox").execute();
  await remindOfRequestsDueSoon(db, now);
  await remindOfOverdueRequests(db, now);
  await remindOfExpiring(db, now);
  await remindOfReports(db, now);
  await remindOfCopiesLeft(db, lister, now);
  return announced();
}

/** What's in the outbox, which it empties. */
async function announced() {
  const { publish, published } = memoryPublisher<FilesEvent>();
  await drainOutbox(db, { publish });
  everything.push(...published);
  return published;
}

const called = (events: FilesEvent[]) =>
  events.map(({ detailType }) => detailType);
const system = { id: "system", name: "System", email: "" };

describe("a File request's", () => {
  const wanted = { title: "Secret title", kinds: ["payslip" as const] };
  const request = (dueOn: string | null, askedAt = "2027-03-01T10:00:00Z") =>
    on(askedAt, () => asked(olivia, { ...oliver, ...wanted, dueOn }));
  const move = (id: string, dueOn: string | null, moment: string) =>
    on(moment, async () =>
      expect(
        await olivia.editFileRequest(id, { ...wanted, dueOn }),
      ).toMatchObject({ ok: true }),
    );
  const about = (dueOn: string) => ({
    counterparty: { ...oliver.counterparty, name: "Oliver Bennett" },
    operationsTeam: { id: teamId("UK Payroll Team"), name: "UK Payroll Team" },
    legalEntity: { id: oliver.legalEntityId, name: "Acme Construction Ltd" },
    status: "open",
    dueOn,
    askedAt: "2027-03-01T10:00:00.000Z",
  });
  const answered = (id: string) =>
    sent(worker, { recipient: { fileRequestId: id } });

  it.each([
    ["in winter", "2027-03-10", "2027-03-07T23:59:59Z", "2027-03-08T00:00:00Z"],
    ["in summer", "2027-07-10", "2027-07-07T22:59:59Z", "2027-07-07T23:00:00Z"],
  ])(
    "first reminder goes 2 days before it's due, in UK time, once, %s",
    async (_, dueOn, before, moment) => {
      const id = await request(dueOn);

      expect(await reminded(at(before))).toEqual([]);
      expect(await reminded(at(moment))).toEqual([
        {
          source: "poc.files",
          detailType: "File request due soon",
          detail: {
            id: expect.any(String),
            by: system,
            fileRequestId: id,
            fileRequest: about(dueOn),
          },
        },
      ]);
      expect(await reminded(at(moment))).toEqual([]);
      expect(await reminded(after(at(moment), day))).toEqual([]);
    },
  );

  it("first reminder is made up until the day it's due, and never after", async () => {
    await request("2027-03-10");
    expect(called(await reminded(at("2027-03-10T23:05:00Z")))).toEqual([
      "File request due soon",
    ]);

    await request("2027-03-10");
    expect(called(await reminded(at("2027-03-11T00:05:00Z")))).toEqual([
      "File request overdue",
      "File request overdue",
    ]);
  });

  it("first reminder isn't sent once something has answered it, even while that's Checking", async () => {
    const id = await request("2027-03-10");
    const answer = await answered(id);
    const now = at("2027-03-08T09:05:00Z");

    expect(await reminded(now)).toEqual([]);

    // Which left us with nothing.
    await end(db, storage, answer, "THREATS_FOUND", "payslip.pdf");
    expect(called(await reminded(now))).toEqual(["File request due soon"]);
  });

  it("first reminder is only for one made, or moved, with 2 days to go", async () => {
    const now = at("2027-03-08T18:05:00Z");
    await request("2027-03-09", "2027-03-08T09:00:00Z");
    const moved = await request("2027-03-20");
    await move(moved, "2027-03-09", "2027-03-08T09:00:00Z");
    expect(await reminded(now)).toEqual([]);

    const inTime = [
      await request("2027-03-10", "2027-03-08T09:00:00Z"),
      await request("2027-03-20"),
    ];
    await move(inTime[1]!, "2027-03-10", "2027-03-08T09:00:00Z");
    expect(
      (await reminded(now))
        .map(({ detail }) => "fileRequestId" in detail && detail.fileRequestId)
        .sort(),
    ).toEqual(inTime.sort());
  });

  it("title may be put right without its date counting as moved", async () => {
    const id = await request("2027-03-10");
    await on("2027-03-09T09:00:00Z", () =>
      olivia.editFileRequest(id, {
        ...wanted,
        title: "Secret, too",
        dueOn: "2027-03-10",
      }),
    );

    expect(called(await reminded(at("2027-03-09T09:05:00Z")))).toEqual([
      "File request due soon",
    ]);
  });

  it("second reminder goes the day after it was due, once, saying if anything has answered it", async () => {
    const silent = await request("2027-03-10");
    const over = await request("2027-03-10");
    await answered(over);
    const now = at("2027-03-10T23:05:00Z");
    await reminded(now);

    const events = await reminded(after(now, hour));

    expect(events).toHaveLength(2);
    for (const [id, isAnswered] of [
      [silent, false],
      [over, true],
    ] as const) {
      expect(events).toContainEqual({
        source: "poc.files",
        detailType: "File request overdue",
        detail: {
          id: expect.any(String),
          by: system,
          fileRequestId: id,
          fileRequest: about("2027-03-10"),
          answered: isAnswered,
        },
      });
    }
    expect(await reminded(after(now, 2 * hour))).toEqual([]);
  });

  it("reminders stop once it's Completed or Cancelled, and none has no date", async () => {
    for (const as of ["completed", "cancelled"] as const) {
      await olivia.closeFileRequest(await request("2027-03-10"), as);
    }
    await request(null);

    expect(await reminded(at("2027-03-08T09:05:00Z"))).toEqual([]);
    expect(await reminded(at("2027-03-11T09:05:00Z"))).toEqual([]);
  });

  it("reminders may both go again once its date moves", async () => {
    const id = await request("2027-03-10");
    const both = ["2027-03-08T09:05:00Z", "2027-03-11T09:05:00Z"];
    for (const now of both) expect(await reminded(at(now))).toHaveLength(1);

    await move(id, "2027-03-20", "2027-03-12T09:00:00Z");

    for (const now of both) expect(await reminded(at(now))).toEqual([]);
    expect(called(await reminded(at("2027-03-18T09:05:00Z")))).toEqual([
      "File request due soon",
    ]);
    expect(called(await reminded(at("2027-03-21T09:05:00Z")))).toEqual([
      "File request overdue",
    ]);
  });

  it("reminders change nothing of it", async () => {
    const id = await request("2027-03-10");
    await reminded(at("2027-03-08T09:05:00Z"));
    await reminded(at("2027-03-11T09:05:00Z"));

    expect((await olivia.readFileRequest(id))!.changes).toHaveLength(1);
  });

  it("second reminder isn't sent of one long overdue", async () => {
    await request("2027-03-10");
    // Overdue since the 11th.
    expect(await reminded(at("2027-03-19T00:05:00Z"))).toEqual([]);
    expect(called(await reminded(at("2027-03-18T23:05:00Z")))).toEqual([
      "File request overdue",
    ]);
  });
});

const secret = {
  title: "Secret title",
  message: "Secret message",
  holding: { "secret.pdf": "payslip", "secret-too.csv": "other" },
} as const;

/** An Available one, sent this way. */
const made = (direction: TransferDirection, by?: FilesData) =>
  available(db, storage, {
    as: by ?? (direction === "out" ? olivia : worker),
    ...secret,
    ...(direction === "in" && {
      recipient: {
        from: counterparty("Oliver Bennett"),
        legalEntityId: oliver.legalEntityId,
      },
    }),
  });

const download = async (
  files: FilesData,
  { files: held }: { files: Record<string, string> },
  side: TransferSide,
) =>
  expect(
    await files.download(
      { fileId: held["secret.pdf"]!, side },
      { networkAddress: null, browser: null },
    ),
  ).toMatchObject({ ok: true });

const set = (id: string, values: object) =>
  db.updateTable("transfers").set(values).where("id", "=", id).execute();

const said = (direction: TransferDirection, changes: object = {}) => ({
  direction,
  counterparty: { ...oliver.counterparty, name: "Oliver Bennett" },
  operationsTeam: { id: teamId("UK Payroll Team"), name: "UK Payroll Team" },
  legalEntity: { id: oliver.legalEntityId, name: "Acme Construction Ltd" },
  fileRequestId: null,
  fileCount: 2,
  status: "available",
  sentAt: expect.any(String),
  expiresOn: expect.any(String),
  ...changes,
});

const report = (side: TransferSide) =>
  ({ act: "report", side, note: "Secret note" }) satisfies MistakeRequest;
const right = (side: TransferSide) =>
  ({ act: "right", side, note: "Secret note" }) satisfies MistakeRequest;

/** An Oliver whose email has changed since he last used Files. */
async function emailMoved() {
  await recordUse(db, { ...person("Oliver"), email: "oliver@old.example" });
  await receiveEmailChanged(db, {
    id: "01KH00000000000000000000EC",
    userId: person("Oliver").id,
    from: "oliver@old.example",
    to: "oliver.now@outside.example",
    at: "2026-12-28T10:00:00.000Z",
  });
}

describe("a Transfer about to expire", () => {
  // In summer time, since the 30th.
  const expiresOn = "2087-04-07";
  const before = at("2087-03-30T22:59:59Z");
  const now = at("2087-03-30T23:00:00Z");
  const expiring = async (...parts: Parameters<typeof made>) => {
    const transfer = await made(...parts);
    await set(transfer.id, { expiresOn });
    return transfer;
  };

  it.each([
    ["out", testUser.id, testUser.email],
    ["in", person("Oliver").id, "oliver.now@outside.example"],
  ] as const)(
    "is announced 7 days before, in UK time, once, with who sent it %s by their email now",
    async (direction, id, email) => {
      await emailMoved();
      const transfer = await expiring(direction);

      expect(await reminded(before)).toEqual([]);
      expect(await reminded(now)).toEqual([
        {
          source: "poc.files",
          detailType: "Transfer expiring",
          detail: {
            id: expect.any(String),
            by: system,
            transferId: transfer.id,
            transfer: said(direction, { expiresOn }),
            sender: { id, email },
          },
        },
      ]);
      expect(await reminded(now)).toEqual([]);
      expect(await reminded(after(now, day))).toEqual([]);
      expect(
        (await administrator.readTransfer(transfer.id))!.changes,
      ).toHaveLength(2);
    },
  );

  it("isn't once it's Collected, which its sender's own Download doesn't do", async () => {
    const collected = await expiring("out");
    await download(worker, collected, theirs);
    const kept = await expiring("out");
    await download(olivia, kept, ours);

    expect(await reminded(now)).toMatchObject([
      { detail: { transferId: kept.id } },
    ]);
  });

  it("isn't while it's Reported, but is once that's answered", async () => {
    const { id } = await expiring("out");
    expect(await worker.sayOf(id, report(theirs))).toEqual(yes);
    expect(await reminded(now)).toEqual([]);

    expect(await olivia.sayOf(id, right(ours))).toEqual(yes);
    expect(called(await reminded(now))).toEqual(["Transfer expiring"]);
  });

  it("is made up until its last day, and never once that's over, expired yet or not", async () => {
    await expiring("out");
    const over = at("2087-04-07T23:00:00Z");
    expect(await reminded(over)).toEqual([]);

    expect(called(await reminded(after(over, -1000)))).toEqual([
      "Transfer expiring",
    ]);
  });

  it("isn't once it's over some other way, or before it's Available", async () => {
    const recalled = await expiring("out");
    await olivia.recall(recalled.id, {
      side: ours,
      reason: "no_longer_needed",
      note: "",
    });
    await set(await sent(olivia, secret), { expiresOn });

    expect(await reminded(now)).toEqual([]);
  });
});

describe("a Report nobody has answered", () => {
  const reportedAt = at("2087-03-01T14:30:00Z");
  const now = after(reportedAt, 24 * hour);
  /** One sent this way, Reported at `reportedAt`. */
  const reported = async (direction: TransferDirection) => {
    const { id } = await made(direction);
    const [by, side] =
      direction === "out"
        ? ([worker, theirs] as const)
        : ([olivia, ours] as const);
    expect(await by.sayOf(id, report(side))).toEqual(yes);
    await set(id, { reportedAt, expiresOn: "2087-04-10" });
    return id;
  };

  it.each(["out", "in"] as const)(
    "is announced 24 hours after one sent %s was Reported, once",
    async (direction) => {
      const id = await reported(direction);

      expect(await reminded(after(now, -1))).toEqual([]);
      expect(await reminded(now)).toEqual([
        {
          source: "poc.files",
          detailType: "Transfer report unanswered",
          detail: {
            id: expect.any(String),
            by: system,
            transferId: id,
            transfer: said(direction, { expiresOn: "2087-04-10" }),
          },
        },
      ]);
      expect(await reminded(now)).toEqual([]);
      expect(await reminded(after(now, day))).toEqual([]);
    },
  );

  it("isn't once its sending side has answered, either way", async () => {
    await olivia.sayOf(await reported("out"), right(ours));
    await olivia.sayOf(await reported("out"), {
      act: "mistake",
      side: ours,
      reason: "wrong_file",
      note: "",
    });

    expect(await reminded(now)).toEqual([]);
  });

  it("is announced again of a Transfer Reported again", async () => {
    const id = await reported("out");
    expect(await reminded(now)).toHaveLength(1);
    await olivia.sayOf(id, right(ours));
    await worker.sayOf(id, report(theirs));
    await set(id, { reportedAt: now });

    expect(await reminded(after(now, 23 * hour))).toEqual([]);
    expect(called(await reminded(after(now, 24 * hour)))).toEqual([
      "Transfer report unanswered",
    ]);
  });

  it("is announced of one that has Expired since, which still wants an answer, but not of one Erased", async () => {
    const expired = await reported("out");
    await set(expired, { expiresOn: "2026-01-01" });
    await expireTransfers(job, new Date());
    expect(
      await administrator.eraseTransfer(await reported("out"), "Secret"),
    ).toEqual(yes);

    expect(await reminded(now)).toMatchObject([
      { detail: { transferId: expired, transfer: { status: "expired" } } },
    ]);
  });

  it("isn't announced long after", async () => {
    await reported("out");
    const last = after(now, lateBy * day);

    expect(await reminded(last)).toEqual([]);
    expect(await reminded(after(last, -1000))).toHaveLength(1);
  });
});

describe("copies nobody has answered for", () => {
  const askedAt = at("2087-02-10T13:30:00Z");
  const now = at("2087-02-12T13:30:00Z");

  /** A Misdelivery `by` downloaded, asked about at `askedAt`. */
  async function misdelivered(
    direction: TransferDirection,
    by: FilesData[],
    moment = askedAt,
  ) {
    const transfer = await made(direction);
    const [sender, from, to] =
      direction === "out"
        ? ([olivia, ours, theirs] as const)
        : ([worker, theirs, ours] as const);
    for (const each of by) await download(each, transfer, to);
    expect(
      await sender.recall(transfer.id, {
        side: from,
        reason: "wrong_recipient",
        note: "Secret note",
      }),
    ).toMatchObject({ ok: true });
    await set(transfer.id, { misdeliveryAt: moment });
    return transfer.id;
  }
  const people = (events: FilesEvent[]) =>
    events
      .flatMap(({ detail }) => ("person" in detail ? [detail.person] : []))
      .map(({ email }) => email);

  it("is announced 2 days after they were asked, once, for each, by their email now", async () => {
    await emailMoved();
    const lister = fakeLister({
      ...openers,
      [`worker:${oliver.counterparty.id}`]: [
        "Oliver.Now@outside.example",
        person("Olga").email,
      ],
    });
    const id = await misdelivered("out", [worker, colleague]);

    expect(await reminded(after(now, -1), lister)).toEqual([]);
    const events = await reminded(now, lister);
    expect(events).toHaveLength(2);
    expect(events).toContainEqual({
      source: "poc.files",
      detailType: "Copies unanswered",
      detail: {
        id: expect.any(String),
        by: system,
        transferId: id,
        transfer: said("out", { status: "recalled" }),
        person: {
          id: person("Oliver").id,
          email: "oliver.now@outside.example",
        },
      },
    });
    expect(people(events)).toContain(person("Olga").email);
    expect(await reminded(now, lister)).toEqual([]);
    expect(await reminded(after(now, day), lister)).toEqual([]);
  });

  it("goes by the UK's clock when it changes in between", async () => {
    // 14:30 on Friday, and on Sunday, once the clocks went forward.
    await misdelivered("out", [worker], at("2027-03-26T14:30:00Z"));

    expect(await reminded(at("2027-03-28T13:29:59Z"))).toEqual([]);
    expect(await reminded(at("2027-03-28T13:30:00Z"))).toHaveLength(1);
  });

  it("isn't for someone who has answered, whatever they said, or was settled", async () => {
    const id = await misdelivered("in", [olivia, noah]);
    const other = await misdelivered("out", [worker, colleague]);
    await olivia.sayOf(id, { act: "deleted", side: ours });
    await colleague.sayOf(other, {
      act: "cannotConfirm",
      side: theirs,
      note: "Secret note",
    });
    expect(
      await administrator.sayOf(id, {
        act: "settle",
        personId: person("Noah").id,
        note: "Secret note",
      }),
    ).toEqual(yes);

    expect(people(await reminded(now))).toEqual([person("Oliver").email]);
  });

  it("isn't for someone who has left that side, nor later if they come back", async () => {
    await misdelivered("out", [worker, gone]);
    await misdelivered("out", [gone]);

    expect(people(await reminded(now))).toEqual([person("Oliver").email]);

    const back = fakeLister({
      [`worker:${oliver.counterparty.id}`]: [person("Lee").email],
    });
    expect(await reminded(after(now, hour), back)).toEqual([]);
  });

  it("is of one that has been Erased since, whose copies are still out there", async () => {
    const id = await misdelivered("out", [worker]);
    await administrator.eraseTransfer(id, "Secret");

    expect(people(await reminded(now))).toEqual([person("Oliver").email]);
  });

  it("waits for the next run when FGA doesn't answer", async () => {
    await misdelivered("out", [worker]);
    const down = fakeLister({}, { unavailable: true });

    const failure = await remindOfCopiesLeft(db, down, now).catch(
      (error: unknown) => error,
    );
    expect(failure).toMatchObject({
      errors: [expect.any(FgaUnavailable)],
    });
    expect(people(await reminded(after(now, hour)))).toEqual([
      person("Oliver").email,
    ]);
  });

  it("isn't announced long after", async () => {
    await misdelivered("out", [worker]);
    const last = after(now, lateBy * day);

    expect(await reminded(last)).toEqual([]);
    expect(await reminded(after(last, -1000))).toHaveLength(1);
  });

  it("goes once when two runs do it at once", async () => {
    await misdelivered("out", [worker]);
    await owner.deleteFrom("outbox").execute();
    const lister = fakeLister(openers);

    expect(
      (
        await Promise.all([
          remindOfCopiesLeft(db, lister, now),
          remindOfCopiesLeft(db, lister, now),
        ])
      ).sort(),
    ).toEqual([0, 1]);
    expect(await announced()).toHaveLength(1);
  });
});

// Last: over every reminder the tests above had announced.
describe("every reminder", () => {
  it("went above, and carries nothing of what was sent, or that it's a Misdelivery", () => {
    expect([...new Set(called(everything))].sort()).toEqual(
      Object.values(filesReminderDetailTypes).sort(),
    );
    for (const { detailType, detail } of everything) {
      expect(detailSchemas[detailType].schema.parse(detail)).toEqual(detail);
      expect(JSON.stringify(detail)).not.toMatch(
        /secret|payslip|wrong_recipient|title|message|note|reason|kind|misdeliver|mistake/i,
      );
    }
  });
});
