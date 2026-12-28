// @vitest-environment node
// A Transfer that goes to another Operations team while someone acts on it.
// From then on the new team sees everything and the old one nothing (ADR
// 0109), so what FGA said of the old team mustn't be acted on.
import { testDb } from "@poc/db/testing";
import type { FilesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { UserLister } from "@poc/fga";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { TransferDirection } from "../lib/transfers.ts";
import { available } from "../test/checked.ts";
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
import { tagClean, testStorage } from "../test/storage.ts";
import { checkMessage } from "./checks.server.ts";
import { remindOfCopiesLeft } from "./reminders.server.ts";
import { expireTransfers } from "./retention.server.ts";
import { scanResultsHandler } from "./scan-results.server.ts";
import { storedFiles } from "./stored-files.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const erasure = await testDb<DB>({ role: "files_erasure" });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();

const uk = teamId("UK Payroll Team");
const portugal = teamId("Portugal Payroll Team");
const paula = "paula@example.com";
const hannahs = person("Hannah");
/** Whom FGA lists in each team, and for Hannah, who has no Legal Entity. */
const openers = {
  [`operations_team:${uk}`]: [testUser.email],
  [`operations_team:${portugal}`]: [paula],
  [`worker:${counterparty("Hannah Price").id}`]: [hannahs.email],
};

const as = (options?: FilesDataOptions) =>
  filesDataOf(db, storage, { erasure, openers, ...options });
const administrator = as({
  user: person("Alice"),
  grants: administratorGrants(),
});
const olivia = as();
const ukGrants = memberGrants("UK Payroll Team");
const hannahGrants = ownGrants("Hannah Price");
const hannah = as({ user: hannahs, grants: hannahGrants });

/**
 * The UK's member, or whoever `options` says, for whom `move` happens just
 * after FGA answers the question numbered `at`.
 */
function movingAs(
  move: () => Promise<unknown>,
  {
    grants = ukGrants,
    at = 1,
    ...options
  }: FilesDataOptions & { at?: number } = {},
) {
  const asker = fakeAsker(grants);
  let asked = 0;
  return as({
    ...options,
    asker: {
      ...asker,
      async check(...question) {
        const answer = await asker.check(...question);
        asked += 1;
        if (asked === at) await move();
        return answer;
      },
    },
  });
}

const toPortugal = (id: string) => async () => {
  expect(await administrator.giveTeam(id, portugal)).toMatchObject({
    ok: true,
  });
};

/** An Available Transfer of the UK's, to or from Hannah. */
async function made(direction: TransferDirection) {
  const transfer = await available(
    db,
    storage,
    direction === "out"
      ? {
          recipient: {
            operationsTeamId: uk,
            counterparty: counterparty("Hannah Price"),
          },
        }
      : {
          as: hannah,
          recipient: {
            from: counterparty("Hannah Price"),
            legalEntityId: null,
          },
        },
  );
  if (direction === "in") await administrator.giveTeam(transfer.id, uk);
  return { id: transfer.id, fileId: transfer.files["payslip.pdf"]! };
}

const seen = (id: string) => administrator.readTransfer(id);
const nowhere = { networkAddress: null, browser: null };
const refused = { ok: false, failure: "notPermitted" };
const ours = "operations_team" as const;

/** Whom the last list kept of our side's openers names. */
async function teamKept(id: string) {
  const rows = await db
    .selectFrom("transferOpeners")
    .select(["version", "email"])
    .where("transferId", "=", id)
    .where("side", "=", ours)
    .orderBy("version", "desc")
    .execute();
  return rows
    .filter(({ version }) => version === rows[0]!.version)
    .map(({ email }) => email);
}

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

describe("the team it had", () => {
  it("can't download from it", async () => {
    const { id, fileId } = await made("in");

    expect(
      await movingAs(toPortugal(id)).download({ fileId, side: ours }, nowhere),
    ).toEqual(refused);

    expect((await seen(id))!.downloads).toEqual([]);
  });

  it("can't download from one whose Legal Entity moved", async () => {
    const { files } = await available(db, storage);
    const team = (operationsTeamId: string) => () =>
      owner
        .updateTable("legalEntityCopies")
        .set({ operationsTeamId })
        .where("id", "=", oliver.legalEntityId)
        .execute();

    const answer = await movingAs(team(portugal)).download(
      { fileId: files["payslip.pdf"]!, side: ours },
      nowhere,
    );
    await team(uk)();

    expect(answer).toEqual(refused);
  });

  it("can't recall it", async () => {
    const { id } = await made("out");

    expect(
      await movingAs(toPortugal(id)).recall(id, {
        side: ours,
        reason: "no_longer_needed",
        note: "",
      }),
    ).toEqual(refused);

    expect(await seen(id)).toMatchObject({ status: "available" });
  });

  it("can't say it isn't for them", async () => {
    const { id } = await made("in");

    expect(
      await movingAs(toPortugal(id)).sayOf(id, {
        act: "report",
        side: ours,
        note: "",
      }),
    ).toEqual(refused);

    expect(await seen(id)).toMatchObject({ reported: false });
  });

  it("can't answer that it was right", async () => {
    const { id } = await made("out");
    await hannah.sayOf(id, { act: "report", side: "counterparty", note: "" });

    expect(
      await movingAs(toPortugal(id)).sayOf(id, {
        act: "right",
        side: ours,
        note: "",
      }),
    ).toEqual(refused);

    expect(await seen(id)).toMatchObject({ reported: true });
  });

  it("can't mark it a mistake once it has ended", async () => {
    const { id } = await made("out");
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2026-01-01" })
      .where("id", "=", id)
      .execute();
    await expireTransfers(job, new Date());

    // It's asked first whether they may, and again to recall it.
    expect(
      await movingAs(toPortugal(id), { at: 2 }).sayOf(id, {
        act: "mistake",
        side: ours,
        reason: "wrong_file",
        note: "",
      }),
    ).toEqual(refused);

    expect(await seen(id)).toMatchObject({ misdelivery: null });
  });

  it("can't answer for its copies, nor is reminded to", async () => {
    const { id, fileId } = await made("in");
    await olivia.download({ fileId, side: ours }, nowhere);
    await hannah.sayOf(id, {
      act: "mistake",
      side: "counterparty",
      reason: "wrong_file",
      note: "",
    });

    expect(
      await movingAs(toPortugal(id)).sayOf(id, { act: "deleted", side: ours }),
    ).toEqual(refused);
    expect((await seen(id))!.copies).toMatchObject([{ answer: null }]);

    await administrator.giveTeam(id, uk);
    const lister = fakeLister(openers);
    let moved = false;
    const days3 = 3 * 24 * 60 * 60 * 1000;
    expect(
      await remindOfCopiesLeft(
        db,
        {
          async usersOf(...question) {
            const emails = await lister.usersOf(...question);
            if (!moved) await toPortugal(id)();
            moved = true;
            return emails;
          },
        },
        new Date(Date.now() + days3),
      ),
    ).toBe(0);
  });

  it("can't change a File request of its Legal Entity", async () => {
    const id = await asked(olivia, {
      ...oliver,
      title: "Timesheet",
      kinds: ["other"],
      dueOn: null,
    });
    const team = (operationsTeamId: string) => () =>
      owner
        .updateTable("legalEntityCopies")
        .set({ operationsTeamId })
        .where("id", "=", oliver.legalEntityId)
        .execute();

    const answer = await movingAs(team(portugal)).closeFileRequest(
      id,
      "cancelled",
    );
    await team(uk)();

    expect(answer).toEqual(refused);
    expect(await olivia.readFileRequest(id)).toMatchObject({ status: "open" });
  });
});

describe("the team it has now", () => {
  it("is who could open it when it was Reported", async () => {
    const { id } = await made("out");

    expect(
      await movingAs(toPortugal(id), {
        user: hannahs,
        grants: hannahGrants,
      }).sayOf(id, { act: "report", side: "counterparty", note: "" }),
    ).toMatchObject({ ok: true });

    expect(await teamKept(id)).toEqual([paula]);
  });

  it("is who could open it when it was Recalled", async () => {
    const { id } = await made("in");

    expect(
      await movingAs(toPortugal(id), {
        user: hannahs,
        grants: hannahGrants,
      }).recall(id, { side: "counterparty", reason: "wrong_file", note: "" }),
    ).toMatchObject({ ok: true });

    expect(await teamKept(id)).toEqual([paula]);
  });

  it("is who can open it once it's Available", async () => {
    const id = await sent(olivia, {
      recipient: {
        operationsTeamId: uk,
        counterparty: counterparty("Hannah Price"),
      },
    });
    const file = await db
      .selectFrom("transferFiles")
      .select(["id", "storageKey"])
      .where("transferId", "=", id)
      .executeTakeFirstOrThrow();
    await tagClean(storage.link, file.storageKey);
    await owner
      .insertInto("fileScans")
      .values({ storageKey: file.storageKey, result: "clean" })
      .execute();
    const lister = fakeLister(openers);
    let moved = false;
    const moving: UserLister = {
      async usersOf(...question) {
        const emails = await lister.usersOf(...question);
        if (!moved) await toPortugal(id)();
        moved = true;
        return emails;
      },
    };

    await scanResultsHandler({
      db,
      files: storedFiles(storage.link),
      lister: moving,
      checks: { schedule: async () => {} },
      scanAgain: async () => {},
      publisher: memoryPublisher<FilesEvent>(),
      now: () => new Date(Date.now() + 5 * 60 * 1000),
    })(checkMessage(id));

    expect(await seen(id)).toMatchObject({ status: "available" });
    expect(await teamKept(id)).toEqual([paula]);
  });

  it("is told that it was Erased, and the old one isn't", async () => {
    const { id } = await made("out");
    const publisher = memoryPublisher<FilesEvent>();
    // Once what its Event says has been read.
    let moved = false;
    const moving = as({
      user: person("Alice"),
      grants: administratorGrants(),
      publisher,
      erasure: new Proxy(erasure, {
        get(target, key) {
          if (key !== "transaction") return Reflect.get(target, key) as unknown;
          return () => ({
            execute: async (
              run: Parameters<
                ReturnType<typeof target.transaction>["execute"]
              >[0],
            ) => {
              if (!moved) await toPortugal(id)();
              moved = true;
              return target.transaction().execute(run);
            },
          });
        },
      }),
    });

    expect(await moving.eraseTransfer(id, "asked to")).toMatchObject({
      ok: true,
    });

    expect(
      publisher.published.find(
        ({ detailType }) => detailType === "Transfer erased",
      )?.detail,
    ).toMatchObject({ transfer: { operationsTeam: { id: portugal } } });
  });
});
