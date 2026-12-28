// @vitest-environment node
import { testDb } from "@poc/db/testing";
import {
  detailSchemas,
  fileRequestDetailTypes,
  type FilesEvent,
  transferDetailTypes,
} from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { MistakeRequest } from "../lib/mistakes.ts";
import type { TransferDirection, TransferSide } from "../lib/transfers.ts";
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
import { testStorage } from "../test/storage.ts";
import type { FilesData } from "./files.server.ts";
import { receiveEmailChanged, recordUse } from "./people.server.ts";
import { expireTransfers } from "./retention.server.ts";

// What Files announces through its outbox (ADR 0117), each once the write it
// tells of has committed. Everything a test here has Files hold is secret,
// and the last test reads back every Event the others had it publish.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const erasure = await testDb<DB>({ role: "files_erasure" });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();

const publisher = memoryPublisher<FilesEvent>();
/** Every Event since the first test. */
const everything: FilesEvent[] = [];

/** The Events published since this was last asked. */
function announced(): FilesEvent[] {
  const events = publisher.published.splice(0);
  everything.push(...events);
  return events;
}

beforeEach(async () => {
  announced();
  await owner.deleteFrom("people").execute();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

const as = (options?: FilesDataOptions) =>
  filesDataOf(db, storage, { erasure, publisher, ...options });
const them = (
  name: string,
  grants: Grants,
  openers?: FilesDataOptions["openers"],
) => as({ user: person(name), grants, openers });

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
const olivia = as({ openers });
const noah = them("Noah", memberGrants("UK Payroll Team"), openers);
const worker = them("Oliver", ownGrants("Oliver Bennett"), openers);
const colleague = them("Olga", ownGrants("Oliver Bennett"), openers);
/** A Worker with no Legal Entity to find a team by. */
const hannah = them("Hannah", ownGrants("Hannah Price"));
const administrator = them("Alice", administratorGrants(), openers);
const system = { id: "system", name: "System", email: "" };

const ours = "operations_team" as const;
const theirs = "counterparty" as const;

const secret = {
  title: "Secret title",
  message: "Secret message",
  holding: { "secret.pdf": "payslip", "secret-too.csv": "other" },
} as const;
const why = { reason: "wrong_recipient", note: "Secret note" } as const;
const report = (side: TransferSide) =>
  ({ act: "report", side, note: "Secret note" }) satisfies MistakeRequest;
const mistake = (side: TransferSide) =>
  ({ act: "mistake", side, ...why }) satisfies MistakeRequest;

const request = {
  ...oliver,
  title: "Secret title",
  kinds: ["payslip" as const],
  dueOn: "2099-05-01",
};

const from = {
  recipient: {
    from: counterparty("Oliver Bennett"),
    legalEntityId: oliver.legalEntityId,
  },
};

/** An Available one, sent this way, whose own Events are over. */
async function made(direction: TransferDirection, parts: object = {}) {
  const transfer = await available(db, storage, {
    as: direction === "out" ? olivia : worker,
    publisher,
    ...secret,
    ...(direction === "in" && from),
    ...parts,
  });
  announced();
  return transfer;
}

async function expire(id: string) {
  await db
    .updateTable("transfers")
    .set({ expiresOn: "2026-01-01" })
    .where("id", "=", id)
    .execute();
  await expireTransfers(job, new Date());
  await drainOutbox(db, publisher);
}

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

/** What each of `events` is called. */
const called = (events: FilesEvent[]) =>
  events.map(({ detailType }) => detailType);

/** What an Event says of one `made`, unless it says otherwise. */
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

const event = (
  detailType: FilesEvent["detailType"],
  by: object,
  transferId: string,
  more: object = {},
) => ({
  source: "poc.files",
  detailType,
  detail: { id: expect.any(String), by, transferId, ...more },
});

const yes = { ok: true, value: undefined };

describe("sending and checking", () => {
  it("says which Transfer was sent and no more, then that it's Available", async () => {
    const id = await sent(olivia, secret);

    expect(announced()).toEqual([event("Transfer updated", testUser, id)]);

    for (const name of Object.keys(secret.holding)) {
      await end(db, storage, id, "NO_THREATS_FOUND", name, publisher);
    }
    expect(announced()).toEqual([
      event("Transfer available", system, id, { transfer: said("out") }),
    ]);
  });

  it("says Refused, with its sender's email now", async () => {
    await recordUse(db, person("Oliver"));
    await receiveEmailChanged(db, {
      id: "01KH00000000000000000000EC",
      userId: person("Oliver").id,
      from: person("Oliver").email,
      to: "oliver.now@outside.example",
      at: "2026-12-28T10:00:00.000Z",
    });
    const id = await sent(worker, { ...secret, ...from });
    announced();
    await end(db, storage, id, "THREATS_FOUND", "secret.pdf", publisher);

    expect(announced()).toEqual([
      event("Transfer refused", system, id, {
        transfer: said("in", { status: "refused" }),
        sender: {
          id: person("Oliver").id,
          email: "oliver.now@outside.example",
        },
      }),
    ]);
  });

  it("says that one arrived with no team, then which team it's given to", async () => {
    const id = await sent(hannah, {
      ...secret,
      recipient: { from: counterparty("Hannah Price"), legalEntityId: null },
    });
    for (const name of Object.keys(secret.holding)) {
      await end(db, storage, id, "NO_THREATS_FOUND", name, publisher);
    }
    const nobodys = said("in", {
      counterparty: { ...counterparty("Hannah Price"), name: "Hannah Price" },
      operationsTeam: null,
      legalEntity: null,
    });
    expect(announced().slice(1)).toEqual([
      event("Transfer arrived with no team", system, id, { transfer: nobodys }),
    ]);

    await administrator.giveTeam(id, teamId("Portugal Payroll Team"));
    await administrator.giveTeam(id, teamId("Portugal Payroll Team"));
    expect(announced()).toEqual([
      event("Transfer given to a team", person("Alice"), id, {
        transfer: {
          ...nobodys,
          operationsTeam: {
            id: teamId("Portugal Payroll Team"),
            name: "Portugal Payroll Team",
          },
        },
      }),
    ]);
  });

  it("doesn't tell a team of one still Checking that it's given", async () => {
    const id = await sent(hannah, {
      ...secret,
      recipient: { from: counterparty("Hannah Price"), legalEntityId: null },
    });
    announced();
    await administrator.giveTeam(id, teamId("UK Payroll Team"));

    expect(called(announced())).toEqual(["Transfer updated"]);
  });

  it("says only that something changed when it's first Collected, or Expires", async () => {
    const transfer = await made("out");
    await download(olivia, transfer, ours);
    expect(announced()).toEqual([]);
    await download(worker, transfer, theirs);
    expect(announced()).toEqual([
      event("Transfer updated", person("Oliver"), transfer.id),
    ]);
    await download(colleague, transfer, theirs);
    expect(announced()).toEqual([]);

    await expire(transfer.id);
    expect(announced()).toEqual([
      event("Transfer updated", system, transfer.id),
    ]);
  });

  it("announces nothing that was refused", async () => {
    const { id } = await made("out");

    await worker.recall(id, { side: theirs, ...why });
    await noah.eraseTransfer(id, "Secret");
    await worker.giveTeam(id, teamId("UK Payroll Team"));
    await olivia.sayOf(id, report(ours));

    expect(announced()).toEqual([]);
  });
});

describe("taking one back", () => {
  it("says Recalled, with its sender when someone else recalled it", async () => {
    for (const [by, author, sender] of [
      [olivia, testUser, null],
      [noah, person("Noah"), { id: testUser.id, email: testUser.email }],
    ] as const) {
      const { id } = await made("out");
      await by.recall(id, {
        side: ours,
        reason: "no_longer_needed",
        note: "Secret note",
      });
      expect(announced()).toEqual([
        event("Transfer recalled", author, id, {
          transfer: said("out", { status: "recalled" }),
          sender,
          toldApart: [],
        }),
      ]);
    }
  });

  it("says nothing of one recalled while Checking but that it changed", async () => {
    const id = await sent(olivia, secret);
    announced();
    await noah.recall(id, { side: ours, ...why });

    expect(announced()).toEqual([
      event("Transfer updated", person("Noah"), id),
    ]);
  });

  it("asks each person still there, by their email now, to delete what they downloaded", async () => {
    const transfer = await made("out");
    const left = them("Lee", ownGrants("Oliver Bennett"), openers);
    for (const each of [worker, left]) await download(each, transfer, theirs);
    // One who only sent it, and one who downloaded nothing, aren't asked.
    await download(olivia, transfer, ours);
    await recordUse(db, { ...person("Oliver"), email: "OLIVER@old.example" });
    await receiveEmailChanged(db, {
      id: "01KH00000000000000000000ED",
      userId: person("Oliver").id,
      from: "oliver@old.example",
      to: person("Oliver").email,
      at: "2026-12-28T10:00:00.000Z",
    });
    announced();

    await olivia.recall(transfer.id, { side: ours, ...why });

    const recalled = { transfer: said("out", { status: "recalled" }) };
    expect(announced()).toEqual([
      event("Transfer became a Misdelivery", testUser, transfer.id, recalled),
      event("Copies to delete", testUser, transfer.id, {
        ...recalled,
        person: { id: person("Oliver").id, email: person("Oliver").email },
      }),
      event("Transfer recalled", testUser, transfer.id, {
        ...recalled,
        sender: null,
        toldApart: [person("Oliver").email],
      }),
    ]);
  });

  it("asks them however their email was typed when they downloaded it", async () => {
    const transfer = await made("out");
    const typed = as({
      user: { ...person("Olga"), email: "OLGA@Outside.example" },
      grants: ownGrants("Oliver Bennett"),
    });
    await download(typed, transfer, theirs);
    announced();
    await olivia.recall(transfer.id, { side: ours, ...why });

    expect(announced()[1]).toMatchObject({
      detailType: "Copies to delete",
      detail: { person: { email: person("Olga").email } },
    });
  });

  it("asks one Event a person, when one that has ended is marked", async () => {
    const transfer = await made("in");
    for (const each of [olivia, noah]) await download(each, transfer, ours);
    await expire(transfer.id);
    announced();

    await worker.sayOf(transfer.id, mistake(theirs));

    const events = announced();
    expect(called(events)).toEqual([
      "Transfer became a Misdelivery",
      "Copies to delete",
      "Copies to delete",
    ]);
    expect(
      events.flatMap(({ detail }) =>
        "person" in detail ? [detail.person.email] : [],
      ),
    ).toEqual([person("Noah").email, testUser.email]);

    await olivia.sayOf(transfer.id, {
      act: "cannotConfirm",
      side: ours,
      note: "Secret note",
    });
    expect(announced()).toEqual([
      event("Copies not confirmed", testUser, transfer.id, {
        transfer: said("in", { status: "expired" }),
      }),
    ]);
    // Settled for noah by an Administrator, whose note goes no further.
    expect(
      await administrator.sayOf(transfer.id, {
        act: "settle",
        personId: person("Noah").id,
        note: "Secret note",
      }),
    ).toEqual(yes);
    expect(announced()).toEqual([
      event("Transfer updated", person("Alice"), transfer.id),
    ]);
    await olivia.sayOf(transfer.id, { act: "deleted", side: ours });
    expect(announced()).toEqual([
      event("Transfer updated", testUser, transfer.id),
    ]);
  });
});

describe("one that isn't for them", () => {
  it("says Reported, then that it was right", async () => {
    const { id } = await made("out");

    await worker.sayOf(id, report(theirs));
    await olivia.sayOf(id, { act: "right", side: ours, note: "Secret note" });

    expect(announced()).toEqual([
      event("Transfer reported", person("Oliver"), id, {
        transfer: said("out"),
      }),
      event("Transfer report answered", testUser, id, {
        transfer: said("out"),
      }),
    ]);
  });

  it("never tells its receiving side that it was a mistake", async () => {
    const { id } = await made("out");
    await worker.sayOf(id, report(theirs));
    announced();
    await olivia.sayOf(id, mistake(ours));

    const events = announced();
    expect(called(events)).toEqual([
      "Transfer became a Misdelivery",
      "Transfer recalled",
    ]);
    expect(JSON.stringify(events[1])).not.toMatch(/mis|mistake|report/i);
  });
});

describe("erasing", () => {
  it("tells both sides of one that was Available, and of no other", async () => {
    const live = await made("out");
    const over = await made("out");
    await expire(over.id);
    announced();

    for (const { id } of [live, over]) {
      expect(await administrator.eraseTransfer(id, "Secret reason")).toEqual(
        yes,
      );
    }

    expect(announced()).toEqual([
      event("Transfer erased", person("Alice"), live.id, {
        transfer: said("out", { status: "erased" }),
      }),
      event("Transfer updated", person("Alice"), over.id),
    ]);
  });
});

describe("a File request", () => {
  const about = {
    counterparty: { ...oliver.counterparty, name: "Oliver Bennett" },
    operationsTeam: { id: teamId("UK Payroll Team"), name: "UK Payroll Team" },
    legalEntity: { id: oliver.legalEntityId, name: "Acme Construction Ltd" },
    status: "open",
    dueOn: "2099-05-01",
    askedAt: expect.any(String),
  };
  const requestEvent = (
    detailType: FilesEvent["detailType"],
    by: object,
    fileRequestId: string,
    more: object = {},
  ) => ({
    source: "poc.files",
    detailType,
    detail: { id: expect.any(String), by, fileRequestId, ...more },
  });

  it("is announced made, edited and Cancelled, and whether its date moved", async () => {
    const id = await asked(olivia, request);
    const wanted = { title: "Secret, too", kinds: request.kinds };
    await noah.editFileRequest(id, { ...wanted, dueOn: request.dueOn });
    // Which changes nothing.
    await noah.editFileRequest(id, { ...wanted, dueOn: request.dueOn });
    await noah.editFileRequest(id, { ...wanted, dueOn: null });
    await olivia.closeFileRequest(id, "cancelled");
    await olivia.closeFileRequest(id, "cancelled");

    expect(announced()).toEqual([
      requestEvent("File request made", testUser, id, { fileRequest: about }),
      requestEvent("File request edited", person("Noah"), id, {
        fileRequest: about,
        dueOnMoved: false,
      }),
      requestEvent("File request edited", person("Noah"), id, {
        fileRequest: { ...about, dueOn: null },
        dueOnMoved: true,
      }),
      requestEvent("File request cancelled", testUser, id, {
        fileRequest: { ...about, dueOn: null, status: "cancelled" },
      }),
    ]);

    await administrator.eraseFileRequestTitle(id, "Secret reason");
    expect(announced()).toEqual([
      requestEvent("File request updated", person("Alice"), id),
    ]);
  });

  it("changes, for its open pages, with whatever answers it, and once Completed", async () => {
    const id = await asked(olivia, request);
    announced();
    const answer = await available(db, storage, {
      as: worker,
      publisher,
      ...secret,
      recipient: { fileRequestId: id },
    });
    const events = announced();
    expect(called(events)).toEqual([
      "Transfer updated",
      "File request updated",
      "Transfer available",
      "File request updated",
    ]);
    expect(events[2]!.detail).toMatchObject({
      transfer: { fileRequestId: id },
    });

    await download(olivia, answer, ours);
    await expire(answer.id);
    await administrator.eraseTransfer(answer.id, "Secret reason");
    expect(called(announced())).toEqual(
      ["", "", ""].flatMap(() => ["Transfer updated", "File request updated"]),
    );

    await olivia.closeFileRequest(id, "completed");
    expect(announced()).toEqual([
      requestEvent("File request updated", testUser, id),
    ]);
  });
});

it("leaves what the Bus wouldn't take in the outbox, and does the write all the same", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const failing = as({
    openers,
    publisher: {
      publish: async () => {
        throw new Error("No Bus");
      },
    },
  });
  const id = await sent(failing, secret);
  expect(error).toHaveBeenCalled();
  error.mockRestore();
  expect(announced()).toEqual([]);

  await drainOutbox(db, publisher);
  expect(announced()).toEqual([event("Transfer updated", testUser, id)]);
});

it("announces an administrator's own files as anyone's", async () => {
  const both = as({ grants: administratorIn("UK Payroll Team"), openers });
  const { id } = await made("out");
  await both.recall(id, {
    side: ours,
    reason: "no_longer_needed",
    note: "Secret note",
  });
  expect(called(announced())).toEqual(["Transfer recalled"]);
});

// Last: over every Event the tests above had published.
describe("every Event Files announces", () => {
  it("was published above, and carries nothing of what was sent, or that anyone typed", () => {
    announced();
    expect([...new Set(called(everything))].sort()).toEqual(
      [
        ...Object.values(transferDetailTypes),
        ...Object.values(fileRequestDetailTypes),
      ].sort(),
    );
    for (const { detailType, detail } of everything) {
      // Nothing but what its shape says.
      expect(detailSchemas[detailType].schema.parse(detail)).toEqual(detail);
      const text = JSON.stringify(detail);
      expect(text).not.toMatch(
        /secret|payslip|other|wrong_recipient|no_longer_needed|title|message|note|reason|kind/i,
      );
      expect(text).not.toMatch(/misdeliver|mistake/i);
    }
  });
});
