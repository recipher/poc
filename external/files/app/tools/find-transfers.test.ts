// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { resultLimitBytes } from "@poc/tools";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { expireTransfers } from "../data/retention.server.ts";
import { ukDateOf } from "../lib/file-kinds.ts";
import { type TransferStatus, transferStatuses } from "../lib/transfers.ts";
import { available, end } from "../test/checked.ts";
import {
  administratorIn,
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
const erasure = await testDb<DB>({ role: "files_erasure" });
const job = await testDb<DB>({ role: "files_retention" });
const storage = await testStorage();

const people = {
  /** On the UK Payroll Team. */
  olivia: {},
  /** Oliver Bennett, the Worker. */
  oliver: { user: person("Oliver"), grants: ownGrants("Oliver Bennett") },
  /** An Administrator in no team. */
  alice: { user: person("Alice"), grants: administratorGrants() },
  /** On the Portugal Payroll Team alone. */
  tiago: {
    user: person("Tiago"),
    grants: memberGrants("Portugal Payroll Team"),
  },
  /** One of a Payroll provider's people, whose basis is made to differ. */
  pat: { user: person("Pat"), grants: ownGrants("Liffey Payroll Bureau") },
  /** Nobody's, but let into Files. */
  zed: { user: person("Zed"), grants: {} as Grants },
} satisfies Record<string, FilesDataOptions>;
type Who = keyof typeof people;

const as = (who: Who) => filesDataOf(db, storage, { erasure, ...people[who] });

interface Row {
  link: string;
  direction: string;
  status: string;
  canDownload: boolean;
  whyNot: string | null;
  [field: string]: unknown;
}
const found = (who: Who, input: Record<string, unknown> = {}) =>
  resultOf<{ total: number; page: number; pages: number; transfers: Row[] }>(
    filesToolsAs(db, storage, people[who]),
    "find_transfers",
    input,
  );
const links = async (who: Who, input?: Record<string, unknown>) =>
  (await found(who, input)).transfers.map(({ link }) => link);
const pageOf = (id: string) => `/files/transfers/${id}`;

const fromOliver = {
  from: counterparty("Oliver Bennett"),
  legalEntityId: oliver.legalEntityId,
};
const download = (who: Who, fileId: string, side: "counterparty") =>
  as(who).download({ fileId, side }, { networkAddress: null, browser: null });

/** Its last day gone, as the hourly job then leaves it. */
async function expire(id: string) {
  await db
    .updateTable("transfers")
    .set({ expiresOn: "2026-01-01" })
    .where("id", "=", id)
    .execute();
  await expireTransfers(job, new Date());
}

// Each test's own alone.
beforeEach(async () => {
  for (const table of [
    "downloads",
    "transferCopyAnswers",
    "transferReports",
    "transferOpeners",
    "transferFiles",
    "transfers",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
});

describe("find_transfers", () => {
  it("gives our staff both sides, its status, what kinds of file it has, when, and its page, and nothing else", async () => {
    const { id, files } = await available(db, storage, {
      holding: {
        "a.pdf": "payslip",
        "b.pdf": "contract",
        "c.pdf": "payslip",
      },
    });
    await download("oliver", files["b.pdf"]!, "counterparty");
    const { sentAt, expiresOn } = await db
      .selectFrom("transfers")
      .select(["sentAt", "expiresOn"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    const { at } = await db
      .selectFrom("downloads")
      .select("at")
      .executeTakeFirstOrThrow();

    expect(await found("olivia")).toEqual({
      today: ukDateOf(new Date()),
      total: 1,
      page: 1,
      pages: 1,
      transfers: [
        {
          link: pageOf(id),
          direction: "sent",
          from: "UK Payroll Team",
          to: "Oliver Bennett",
          legalEntity: "Acme Construction Ltd",
          status: "available",
          fileCount: 3,
          fileKinds: ["payslip", "contract"],
          sentAt: sentAt.toISOString(),
          expiresOn,
          collectedAt: at.toISOString(),
          canDownload: true,
          whyNot: null,
        },
      ],
      bytes: expect.any(Number),
    });
  });

  it("gives a Counterparty's people theirs, from their own side, at their own page", async () => {
    await available(db, storage);
    await sent(as("oliver"), { recipient: fromOliver });

    expect((await found("oliver")).transfers).toMatchObject([
      {
        link: "/files/your-files",
        direction: "sent",
        from: "Oliver Bennett",
        to: "UK Payroll Team",
        status: "checking",
        canDownload: false,
        whyNot: expect.stringContaining("still being checked, or has ended"),
      },
      {
        link: "/files/your-files",
        direction: "received",
        from: "UK Payroll Team",
        to: "Oliver Bennett",
        legalEntity: "Acme Construction Ltd",
        status: "available",
        canDownload: true,
      },
    ]);
  });

  it("links a Counterparty's person to the page of their own list that has it", async () => {
    for (let i = 0; i < 11; i++) await available(db, storage);

    const second = await found("oliver", { page: 2 });

    expect(second.transfers.map(({ link }) => link)).toEqual([
      "/files/your-files?for-you=2",
    ]);
  });

  it("finds nobody more than their own pages show", async () => {
    const checking = await sent(as("olivia"));
    const { id } = await available(db, storage);
    // Not Available yet, so not our side's to know of.
    const toUs = await sent(as("oliver"), { recipient: fromOliver });

    expect(await links("olivia")).toEqual([pageOf(id), pageOf(checking)]);
    expect(await links("alice")).toEqual([toUs, id, checking].map(pageOf));
    expect((await found("oliver")).total).toBe(2);
    expect((await found("oliver", { status: "checking" })).total).toBe(1);
    for (const who of ["tiago", "pat", "zed"] as const) {
      expect(await found(who)).toMatchObject({ total: 0, transfers: [] });
    }
  });

  it("gives someone on both sides each once, as their own", async () => {
    const { id } = await available(db, storage);
    const tools = filesToolsAs(db, storage, {
      grants: {
        ...memberGrants("UK Payroll Team"),
        ...ownGrants("Oliver Bennett"),
      },
    });

    expect(await resultOf(tools, "find_transfers")).toMatchObject({
      total: 1,
      transfers: [
        { link: pageOf(id), direction: "received", canDownload: true },
      ],
    });
  });

  it("answers 503 when FGA doesn't", async () => {
    const tools = filesToolsAs(db, storage, { unavailable: true });
    expect(await tools.run("find_transfers", {})).toMatchObject({
      status: 503,
    });
  });
});

describe("whether they can download it", () => {
  it("says it's Reported to the side that can't, and to an Administrator on neither", async () => {
    const { id } = await available(db, storage);
    await as("oliver").sayOf(id, {
      act: "report",
      side: "counterparty",
      note: "Secret",
    });

    for (const who of ["oliver", "alice"] as const) {
      expect((await found(who)).transfers).toMatchObject([
        {
          status: "available",
          canDownload: false,
          whyNot: expect.stringContaining("said it isn't for them"),
        },
      ]);
    }
    // Its sender still can.
    expect((await found("olivia")).transfers).toMatchObject([
      { canDownload: true, whyNot: null },
    ]);
  });

  it("says it's for want of an Overseas basis", async () => {
    const liffey = counterparty("Liffey Payroll Bureau");
    const entity = legalEntityId("Acme Construction Ltd");
    await db
      .updateTable("legalEntityCopies")
      .set({ payrollProviderId: liffey.id })
      .where("id", "=", entity)
      .execute();
    await available(db, storage, {
      recipient: { legalEntityId: entity, counterparty: liffey },
    });
    expect((await found("pat")).transfers).toMatchObject([
      { canDownload: true, whyNot: null },
    ]);

    await db
      .updateTable("payrollProviderCopies")
      .set({ overseasBasisReviewDate: "2026-01-01" })
      .where("id", "=", liffey.id)
      .execute();

    for (const who of ["pat", "alice"] as const) {
      expect((await found(who)).transfers).toMatchObject([
        {
          status: "available",
          canDownload: false,
          whyNot: expect.stringContaining(
            "no Overseas basis on record in force",
          ),
        },
      ]);
    }
  });

  it("is only for its two sides", async () => {
    await available(db, storage);

    expect((await found("alice")).transfers).toMatchObject([
      { canDownload: false, whyNot: expect.stringContaining("on neither") },
    ]);
    const joined = filesToolsAs(db, storage, {
      grants: administratorIn("UK Payroll Team"),
    });
    expect(await resultOf(joined, "find_transfers")).toMatchObject({
      transfers: [{ canDownload: true }],
    });
  });

  it("ends with its last day, whether or not it's been made Expired", async () => {
    const { id } = await available(db, storage);
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2026-01-01" })
      .where("id", "=", id)
      .execute();

    expect((await found("oliver")).transfers).toMatchObject([
      {
        status: "available",
        canDownload: false,
        whyNot: expect.stringContaining("still being checked, or has ended"),
      },
    ]);
  });
});

describe("filtering", () => {
  it("goes by the Counterparty's name and the Legal Entity's, in any case, and never by a title", async () => {
    const { id } = await available(db, storage, { title: "Zanzibar" });

    expect(await links("olivia", { counterparty: "bennett OLIVER" })).toEqual([
      pageOf(id),
    ]);
    expect(await links("olivia", { legalEntity: "acme" })).toEqual([
      pageOf(id),
    ]);
    for (const input of [
      { counterparty: "Zanzibar" },
      { counterparty: "Acme" },
      { legalEntity: "Zanzibar" },
      { legalEntity: "Oliver" },
    ]) {
      expect((await found("olivia", input)).total).toBe(0);
    }
  });

  it("goes by direction, from the User's own side", async () => {
    const { id: out } = await available(db, storage);
    const { id: back } = await available(db, storage, {
      as: as("oliver"),
      recipient: fromOliver,
    });

    expect(await links("olivia", { direction: "sent" })).toEqual([pageOf(out)]);
    expect(await links("olivia", { direction: "received" })).toEqual([
      pageOf(back),
    ]);
    const { sentAt } = (await found("olivia", { direction: "sent" }))
      .transfers[0]!;
    expect(
      (await found("oliver", { direction: "received" })).transfers,
    ).toMatchObject([{ sentAt }]);
  });

  it("goes by status and File kind", async () => {
    const { id } = await available(db, storage, {
      holding: { "a.pdf": "contract", "b.pdf": "other" },
    });
    const refused = await sent(as("olivia"));
    await end(db, storage, refused, "THREATS_FOUND", "payslip.pdf");

    expect(await links("olivia", { status: "refused" })).toEqual([
      pageOf(refused),
    ]);
    expect(await links("olivia", { fileKind: "other" })).toEqual([pageOf(id)]);
    // One of ours that was Refused is never theirs to know of.
    expect((await found("oliver", { status: "refused" })).total).toBe(0);
  });

  it("goes by the UK's day it was sent, and its last day, both ends included", async () => {
    const { id } = await available(db, storage);
    await db
      .updateTable("transfers")
      // 1 July 2099 in the UK.
      .set({
        sentAt: new Date("2099-06-30T23:30:00Z"),
        expiresOn: "2099-09-29",
      })
      .where("id", "=", id)
      .execute();

    for (const [input, total] of [
      [{ sentFrom: "2099-07-01", sentTo: "2099-07-01" }, 1],
      [{ sentTo: "2099-06-30" }, 0],
      [{ sentFrom: "2099-07-02" }, 0],
      [{ expiresFrom: "2099-09-29", expiresTo: "2099-09-29" }, 1],
      [{ expiresFrom: "2099-09-30" }, 0],
      [{ expiresTo: "2099-09-28" }, 0],
    ] as const) {
      expect((await found("olivia", input)).total, JSON.stringify(input)).toBe(
        total,
      );
    }
  });
});

describe("what it never gives", () => {
  const secret = {
    title: "Secret title",
    message: "Secret message",
    holding: { "secret.pdf": "payslip" },
  } as const;

  it("is a title, message, file name, note, reason, who acted or that it's a Misdelivery, to anyone", async () => {
    const reported = await available(db, storage, secret);
    await as("oliver").sayOf(reported.id, {
      act: "report",
      side: "counterparty",
      note: "Secret note",
    });
    const recalled = await available(db, storage, secret);
    await download("oliver", recalled.files["secret.pdf"]!, "counterparty");
    await as("olivia").recall(recalled.id, {
      side: "operations_team",
      reason: "wrong_recipient",
      note: "Secret note",
    });

    for (const who of ["olivia", "oliver", "alice"] as const) {
      const text = JSON.stringify(await found(who));
      expect(text).toContain('"total":2');
      expect(text).not.toMatch(
        /secret|olivia|marsh|auth0|@|misdeliver|mistake|wrong/i,
      );
    }
  });

  /** Every filter there is, each alone, and none. */
  const everyFilter: Record<string, unknown>[] = [
    {},
    { counterparty: "Oliver" },
    { legalEntity: "Acme" },
    { direction: "received" },
    { direction: "sent" },
    ...(Object.keys(transferStatuses) as TransferStatus[]).map((status) => ({
      status,
    })),
    { fileKind: "payslip" },
    { sentFrom: "2020-01-01" },
    { expiresTo: "2099-01-01" },
  ];
  const everything = (who: Who) =>
    Promise.all(everyFilter.map((input) => found(who, input)));

  it.each([
    ["ours", "olivia", "operations_team", "oliver"],
    ["theirs", "oliver", "counterparty", "olivia"],
  ] as const)(
    "is that one of %s that had Expired is a Misdelivery: nothing its receiving side finds changes",
    async (_, by, side, to) => {
      const { id, files } = await available(db, storage, {
        ...secret,
        as: as(by),
        ...(by === "oliver" && { recipient: fromOliver }),
      });
      await as(to).download(
        {
          fileId: files["secret.pdf"]!,
          side: side === "counterparty" ? "operations_team" : "counterparty",
        },
        { networkAddress: null, browser: null },
      );
      await expire(id);
      const before = await everything(to);
      expect(before[0]).toMatchObject({ total: 1 });

      expect(
        await as(by).sayOf(id, {
          act: "mistake",
          side,
          reason: "wrong_recipient",
          note: "",
        }),
      ).toMatchObject({ ok: true });

      expect(await everything(to)).toEqual(before);
    },
  );

  it("is why one was recalled: a mistake reads as any other does", async () => {
    for (const reason of ["wrong_file", "no_longer_needed"] as const) {
      const { id } = await available(db, storage, secret);
      await as("olivia").recall(id, {
        side: "operations_team",
        reason,
        note: "",
      });
    }

    const [one, other] = (await found("oliver")).transfers;
    expect({ ...one, sentAt: null }).toEqual({ ...other, sentAt: null });
    expect(one).toMatchObject({ status: "recalled", legalEntity: null });
  });
});

it("fits a full page of the longest names in a result, with its exact total", async () => {
  const long = "é".repeat(200);
  // Everything a Worker may be sent.
  const holding = {
    "a.pdf": "payslip",
    "b.pdf": "contract",
    "c.pdf": "identity_document",
    "d.pdf": "bank_details",
    "e.pdf": "other",
  } as const;
  for (let i = 0; i < 11; i++) await sent(as("olivia"), { holding });
  await owner
    .updateTable("workerCopies")
    .set({ name: long })
    .where("id", "=", oliver.counterparty.id)
    .execute();
  await owner
    .updateTable("legalEntityCopies")
    .set({ legalName: long })
    .where("id", "=", oliver.legalEntityId)
    .execute();

  const first = await found("olivia");

  expect(first).toMatchObject({ total: 11, page: 1, pages: 2 });
  expect(first.transfers).toHaveLength(10);
  expect(first.transfers[0]!.to).toMatch(/^é+…$/);
  expect(first.bytes).toBeLessThan(resultLimitBytes);
});
