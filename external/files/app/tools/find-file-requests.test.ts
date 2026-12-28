// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { resultLimitBytes } from "@poc/tools";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { expireTransfers } from "../data/retention.server.ts";
import { daysAfter, ukDateOf } from "../lib/file-kinds.ts";
import type { AskRequest } from "../lib/file-requests.ts";
import { available, end } from "../test/checked.ts";
import {
  asked,
  counterparty,
  filesDataOf,
  type FilesDataOptions,
  legalEntityId,
  memberGrants,
  oliver,
  ownGrants,
  person,
  sent,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";
import { filesToolsAs, resultOf } from "../test/tools.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();

const people = {
  olivia: {},
  oliver: { user: person("Oliver"), grants: ownGrants("Oliver Bennett") },
  alice: { user: person("Alice"), grants: administratorGrants() },
  tiago: {
    user: person("Tiago"),
    grants: memberGrants("Portugal Payroll Team"),
  },
} satisfies Record<string, FilesDataOptions>;
type Who = keyof typeof people;

const as = (who: Who) => filesDataOf(db, storage, people[who]);

const found = (who: Who, input: Record<string, unknown> = {}) =>
  resultOf<{ total: number; fileRequests: Record<string, unknown>[] }>(
    filesToolsAs(db, storage, people[who]),
    "find_file_requests",
    input,
  );
const links = async (who: Who, input?: Record<string, unknown>) =>
  (await found(who, input)).fileRequests.map(({ link }) => link);
const pageOf = (id: string) => `/files/requests/${id}`;

const day = (days: number) => daysAfter(ukDateOf(new Date()), days);
const ask = (wanted: Partial<AskRequest> = {}) =>
  asked(as("olivia"), {
    ...oliver,
    title: "Secret title",
    kinds: ["payslip", "contract"],
    dueOn: day(7),
    ...wanted,
  } as AskRequest);
/** Makes it due `days` from now, which may have gone by. */
const dueIn = (id: string, days: number) =>
  db
    .updateTable("fileRequests")
    .set({ dueOn: day(days) })
    .where("id", "=", id)
    .execute();

beforeEach(async () => {
  for (const table of [
    "downloads",
    "transferCopyAnswers",
    "transferReports",
    "transferOpeners",
    "transferFiles",
    "transfers",
    "fileRequests",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
});

describe("find_file_requests", () => {
  it("gives our staff who was asked, for what, by when and where it stands, and nothing else", async () => {
    const id = await ask();

    expect(await found("olivia")).toEqual({
      today: day(0),
      total: 1,
      page: 1,
      pages: 1,
      fileRequests: [
        {
          link: pageOf(id),
          counterparty: "Oliver Bennett",
          legalEntity: "Acme Construction Ltd",
          fileKinds: ["payslip", "contract"],
          status: "open",
          dueOn: day(7),
          overdue: false,
          answers: 0,
        },
      ],
      bytes: expect.any(Number),
    });
  });

  it("gives a Counterparty's people the Open ones asked of it, where they answer them", async () => {
    const id = await ask();
    const closed = await ask();
    await as("olivia").closeFileRequest(closed, "completed");
    await ask({
      legalEntityId: legalEntityId("Acme Construction Ltd"),
      counterparty: counterparty("Acme Construction"),
    });

    expect(await links("oliver")).toEqual([
      `/files/your-files/send?request=${id}`,
    ]);
    expect((await found("oliver", { status: "completed" })).total).toBe(0);
    expect((await found("alice")).total).toBe(3);
    expect((await found("tiago")).total).toBe(0);
  });

  it("lists the Open ones first, the soonest due first, then those with no date", async () => {
    const undated = await ask({ dueOn: null });
    const later = await ask({ dueOn: day(9) });
    const sooner = await ask({ dueOn: day(2) });
    const cancelled = await ask({ dueOn: day(1) });
    await as("olivia").closeFileRequest(cancelled, "cancelled");

    expect(await links("olivia")).toEqual(
      [sooner, later, undated, cancelled].map(pageOf),
    );
  });

  it("goes by status, overdue ones being Open too", async () => {
    const open = await ask();
    const overdue = await ask();
    await dueIn(overdue, -1);
    const completed = await ask();
    await dueIn(completed, -1);
    await as("olivia").closeFileRequest(completed, "completed");

    expect(await links("olivia", { status: "open" })).toEqual(
      [overdue, open].map(pageOf),
    );
    expect(await links("olivia", { status: "overdue" })).toEqual([
      pageOf(overdue),
    ]);
    expect(
      (await found("olivia", { status: "overdue" })).fileRequests,
    ).toMatchObject([{ status: "open", overdue: true }]);
    expect(await links("olivia", { status: "completed" })).toEqual([
      pageOf(completed),
    ]);
  });

  it("goes by name, File kind and due date, and never by a title", async () => {
    const id = await ask();

    for (const [input, total] of [
      [{ counterparty: "oliver" }, 1],
      [{ legalEntity: "ACME" }, 1],
      [{ counterparty: "Secret" }, 0],
      [{ legalEntity: "Secret" }, 0],
      [{ fileKind: "contract" }, 1],
      [{ fileKind: "other" }, 0],
      [{ dueFrom: day(7), dueTo: day(7) }, 1],
      [{ dueTo: day(6) }, 0],
      [{ dueFrom: day(8) }, 0],
    ] as const) {
      expect(await links("olivia", input), JSON.stringify(input)).toEqual(
        total ? [pageOf(id)] : [],
      );
    }
  });

  it("never gives a title, who asked or who answered", async () => {
    const fileRequestId = await ask();
    await sent(as("oliver"), {
      recipient: { fileRequestId },
      title: "Secret answer",
    });

    for (const who of ["olivia", "oliver", "alice"] as const) {
      expect(JSON.stringify(await found(who))).not.toMatch(
        /secret|olivia|marsh|auth0|@/i,
      );
    }
  });

  it("fits a full page of the longest names in a result", async () => {
    const long = "é".repeat(200);
    for (let i = 0; i < 11; i++) await ask();
    const names = async (worker: string, legalEntity: string) => {
      await owner
        .updateTable("workerCopies")
        .set({ name: worker })
        .where("id", "=", oliver.counterparty.id)
        .execute();
      await owner
        .updateTable("legalEntityCopies")
        .set({ legalName: legalEntity })
        .where("id", "=", oliver.legalEntityId)
        .execute();
    };
    await names(long, long);

    const first = await found("olivia");
    await names("Oliver Bennett", "Acme Construction Ltd");

    expect(first).toMatchObject({ total: 11, page: 1, pages: 2 });
    expect(first.fileRequests).toHaveLength(10);
    expect(first.bytes).toBeLessThan(resultLimitBytes);
  });
});

describe("how many Transfers have answered it", () => {
  /** What `who` is told of the one there is. */
  const answers = async (who: Who) =>
    (await found(who)).fileRequests[0]!.answers;

  it("counts those the User may know of, but none that came to nothing", async () => {
    const recipient = { fileRequestId: await ask() };
    await available(db, storage, { as: as("oliver"), recipient });
    expect(await answers("olivia")).toBe(1);

    // Checking, which our members aren't told of.
    const checking = await sent(as("oliver"), { recipient });
    expect(await answers("olivia")).toBe(1);
    expect(await answers("oliver")).toBe(2);
    expect(await answers("alice")).toBe(2);

    await end(db, storage, checking, "THREATS_FOUND", "payslip.pdf");
    for (const who of ["olivia", "oliver", "alice"] as const) {
      expect(await answers(who)).toBe(1);
    }
  });

  it("doesn't change when one that had Expired is marked a Misdelivery, which our side isn't told", async () => {
    const { id } = await available(db, storage, {
      as: as("oliver"),
      recipient: { fileRequestId: await ask() },
    });
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2026-01-01" })
      .where("id", "=", id)
      .execute();
    await expireTransfers(job, new Date());
    const before = await found("olivia");
    expect(before.fileRequests).toMatchObject([{ answers: 1 }]);

    await as("oliver").sayOf(id, {
      act: "mistake",
      side: "counterparty",
      reason: "wrong_file",
      note: "",
    });

    expect(await found("olivia")).toEqual(before);
  });
});
