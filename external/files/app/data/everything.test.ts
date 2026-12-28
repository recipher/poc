// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { type Filters, noFilters } from "../lib/everything.ts";
import type { TransferStatus } from "../lib/transfers.ts";
import { transferStatuses } from "../lib/transfers.ts";
import { available } from "../test/checked.ts";
import {
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
  ownGrants,
  person,
  sent,
  testUser,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";
import type { FilesData } from "./files.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const storage = await testStorage();
const member = filesDataOf(db, storage);
const administrator = filesDataOf(db, storage, {
  grants: administratorGrants(),
});
const worker = filesDataOf(db, storage, {
  user: person("Oliver"),
  grants: ownGrants("Oliver Bennett"),
});

const acme = legalEntityId("Acme Construction Ltd");
const recipher = legalEntityId("Recipher Ltd");
const whoIs = (name: string) => {
  const { type, id } = counterparty(name);
  return `${type}:${id}`;
};
const fromOliver = {
  from: counterparty("Oliver Bennett"),
  legalEntityId: acme,
};
const to = (name: string, legalEntity = acme) => ({
  legalEntityId: legalEntity,
  counterparty: counterparty(name),
});

// Each test's own alone.
beforeEach(async () => {
  for (const table of [
    "downloads",
    "transferOpeners",
    "transferFiles",
    "transfers",
    "fileRequests",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
});

const titles = async (
  files: FilesData,
  filters: Partial<Filters> = {},
  words = "",
) =>
  (
    await files.listEverything({ filters: { ...noFilters, ...filters }, words })
  ).entries.map(({ title }) => title);

/** Each of a column's options with its count. */
const counts = async (
  files: FilesData,
  column: keyof Filters,
  { filters = {}, words }: { filters?: Partial<Filters>; words?: string } = {},
) =>
  (
    await files.listEverything({ filters: { ...noFilters, ...filters }, words })
  ).options[column].map(({ label, count }) => [label, count]);

const move = (id: string, status: TransferStatus) =>
  db.updateTable("transfers").set({ status }).where("id", "=", id).execute();

describe("everything", () => {
  it("is Transfers and File requests together, newest first", async () => {
    await sent(member, { title: "Payslip" });
    await asked(member, {
      ...to("Acme Construction"),
      title: "Hours",
      kinds: ["payroll_input"],
      dueOn: "2099-01-31",
    });
    await available(db, storage, {
      as: worker,
      recipient: fromOliver,
      title: "Passport",
    });

    expect((await member.listEverything()).entries).toMatchObject([
      {
        kind: "transfer",
        type: "received",
        title: "Passport",
        shown: ["available"],
        counterparty: { type: "worker", name: "Oliver Bennett" },
      },
      {
        kind: "request",
        type: "asked",
        title: "Hours",
        kinds: ["payroll_input"],
        shown: ["open"],
        lastDay: "2099-01-31",
        legalEntity: { id: acme, name: "Acme Construction Ltd" },
      },
      { type: "sent", title: "Payslip", shown: ["checking"] },
    ]);
  });

  it("is only the User's teams'", async () => {
    await sent(member);
    const portugal = filesDataOf(db, storage, {
      grants: memberGrants("Portugal Payroll Team"),
    });

    expect(await portugal.listEverything()).toMatchObject({
      entries: [],
      found: 0,
      options: { types: [], who: [], legalEntities: [], statuses: [] },
    });
  });

  it("comes ten to a page, searched or not", async () => {
    for (let i = 0; i < 11; i++) await sent(member, { title: `No. ${i}` });

    for (const words of ["", "no."]) {
      const second = await member.listEverything({ words, page: 2 });
      expect(second).toMatchObject({
        found: 11,
        page: 2,
        pages: 2,
        entries: [{ title: "No. 0" }],
      });
    }
    // Past its end is its last page.
    expect((await member.listEverything({ page: 9 })).page).toBe(2);
  });
});

describe("filtering", () => {
  it("takes several of each column, and all of them at once", async () => {
    await sent(member, { title: "To Oliver" });
    await sent(member, {
      title: "To Acme",
      recipient: to("Acme Construction"),
    });
    await sent(member, {
      title: "To Callum",
      recipient: to("Callum Reid", recipher),
    });
    await asked(member, {
      ...to("Acme Construction"),
      title: "From Acme",
      kinds: ["other"],
      dueOn: null,
    });

    const who = [whoIs("Oliver Bennett"), whoIs("Acme Construction")];
    expect(await titles(member, { who })).toEqual([
      "From Acme",
      "To Acme",
      "To Oliver",
    ]);
    expect(await titles(member, { who, types: ["sent"] })).toEqual([
      "To Acme",
      "To Oliver",
    ]);
    expect(
      await titles(member, {
        who,
        types: ["sent", "asked"],
        legalEntities: [acme],
        statuses: ["open"],
      }),
    ).toEqual(["From Acme"]);
    expect(await titles(member, { legalEntities: [recipher] })).toEqual([
      "To Callum",
    ]);
  });

  it("goes by the badge shown, not the status", async () => {
    const collected = await available(db, storage, { title: "Collected" });
    await available(db, storage, { title: "Available" });
    await filesDataOf(db, storage, {
      user: person("Oliver"),
      grants: ownGrants("Oliver Bennett"),
    }).download(
      { fileId: collected.files["payslip.pdf"]!, side: "counterparty" },
      { networkAddress: null, browser: null },
    );
    const request = {
      ...to("Oliver Bennett"),
      kinds: ["other" as const],
      dueOn: null,
    };
    await asked(member, { ...request, title: "Open" });
    const overdue = await asked(member, { ...request, title: "Overdue" });
    await db
      .updateTable("fileRequests")
      .set({ dueOn: "2026-01-01" })
      .where("id", "=", overdue)
      .execute();

    for (const [status, title] of [
      ["available", "Available"],
      ["collected", "Collected"],
      ["open", "Open"],
      ["overdue", "Overdue"],
    ] as const) {
      expect(await titles(member, { statuses: [status] })).toEqual([title]);
    }
  });

  it("finds what needs a team, for an Administrator", async () => {
    await sent(member);
    await sent(
      filesDataOf(db, storage, {
        user: person("Hannah"),
        grants: ownGrants("Hannah Price"),
      }),
      {
        title: "No team yet",
        recipient: { from: counterparty("Hannah Price"), legalEntityId: null },
      },
    );

    expect(await titles(administrator, { statuses: ["needs_team"] })).toEqual([
      "No team yet",
    ]);
    expect(await titles(administrator, { legalEntities: ["none"] })).toEqual([
      "No team yet",
    ]);
  });

  it("offers what a column holds, with how many the others leave", async () => {
    await sent(member);
    await sent(member, { recipient: to("Acme Construction") });
    await asked(member, {
      ...to("Acme Construction"),
      title: "Hours",
      kinds: ["other"],
      dueOn: null,
    });

    expect(await counts(member, "types")).toEqual([
      ["Sent", 2],
      ["Asked", 1],
    ]);
    const filters = { types: ["asked" as const] };
    expect(await counts(member, "types", { filters })).toEqual([
      ["Sent", 2],
      ["Asked", 1],
    ]);
    expect(await counts(member, "who", { filters })).toEqual([
      ["Acme Construction", 1],
      ["Oliver Bennett", 0],
    ]);
    expect(await counts(member, "statuses", { words: "hours" })).toEqual([
      ["Checking", 0],
      ["Open", 1],
    ]);
  });
});

describe("a search", () => {
  it("finds every word, in any case, in the title, who or Legal Entity", async () => {
    await sent(member, { title: "November payslip" });
    await sent(member, { title: "100% of it" });

    expect(await titles(member, {}, "  PAYSLIP oliver ")).toEqual([
      "November payslip",
    ]);
    expect(await titles(member, {}, "construction")).toHaveLength(2);
    expect(await titles(member, {}, "%")).toEqual(["100% of it"]);
    expect(await titles(member, {}, "payslip acme missing")).toEqual([]);
    // A file's name isn't searched for anyone.
    expect(await titles(administrator, {}, "payslip.pdf")).toEqual([]);
  });
});

describe("what's hidden", () => {
  const secret = {
    title: "Secret title",
    holding: { "hush.pdf": "payslip" as const },
  };

  it("is never matched, counted or offered, once its sender recalled it", async () => {
    const { id } = await available(db, storage, {
      as: worker,
      recipient: fromOliver,
      ...secret,
    });
    await available(db, storage, {
      as: worker,
      recipient: fromOliver,
      title: "Ordinary",
    });
    await worker.recall(id, {
      side: "counterparty",
      reason: "wrong_file",
      note: "Between us",
    });

    for (const words of ["secret", "secret title", "hush", "between"]) {
      const none = await member.listEverything({ words });
      expect(none).toMatchObject({ entries: [], found: 0, pages: 1 });
      for (const column of Object.values(none.options)) {
        expect(column.every(({ count }) => count === 0)).toBe(true);
      }
    }
    // A word that others match doesn't tell of it either.
    expect(await member.listEverything({ words: "ordinary" })).toMatchObject({
      found: 1,
    });
    const all = await member.listEverything();
    expect(all.entries.find((each) => each.id === id)).toMatchObject({
      title: null,
      kinds: ["payslip"],
      shown: ["recalled"],
    });
    expect(JSON.stringify(all)).not.toMatch(/secret|hush|between/i);
    // What the User may still know finds it.
    expect((await member.listEverything({ words: "oliver" })).found).toBe(2);

    expect(await titles(administrator, {}, "secret")).toEqual(["Secret title"]);
  });

  it("isn't there at all while it's Checking, nor recalled then", async () => {
    const id = await sent(worker, { recipient: fromOliver, ...secret });

    const tells = async () =>
      JSON.stringify([
        await member.listEverything(),
        await member.listEverything({ words: "secret" }),
        await member.listEverything({ words: "oliver" }),
        await member.listEverything({
          filters: { ...noFilters, who: [whoIs("Oliver Bennett")] },
        }),
      ]);
    const nothing = (which: object) => ({
      entries: [],
      found: 0,
      page: 1,
      pages: 1,
      options: {
        types: [],
        who: [],
        legalEntities: [],
        statuses: [],
        ...which,
      },
    });
    // An address may name anyone, so whom it names is never confirmed.
    const unnamed = {
      value: whoIs("Oliver Bennett"),
      label: "Not found",
      count: 0,
    };
    const expected = [
      nothing({}),
      nothing({}),
      nothing({}),
      nothing({ who: [unnamed] }),
    ];
    expect(JSON.parse(await tells())).toEqual(expected);

    await worker.recall(id, {
      side: "counterparty",
      reason: "wrong_file",
      note: "",
    });
    expect(JSON.parse(await tells())).toEqual(expected);
    expect((await administrator.listEverything()).found).toBe(1);
  });

  it("never says that a request was answered while the answer is Checking", async () => {
    const fileRequestId = await asked(member, {
      ...to("Oliver Bennett"),
      title: "Hours",
      kinds: ["other"],
      dueOn: null,
    });
    await sent(worker, { recipient: { fileRequestId }, ...secret });

    expect(await titles(member, { statuses: ["answered"] })).toEqual([]);
    expect(await counts(member, "statuses")).toEqual([["Open", 1]]);
  });

  it("is an Erased one's title, from everyone", async () => {
    const { id } = await available(db, storage, secret);
    await move(id, "erased");

    expect(await titles(administrator, {}, "secret")).toEqual([]);
    expect(await titles(administrator)).toEqual([null]);
  });

  it("is the same as on a Transfer's own page, whatever its status", async () => {
    const cases = (["out", "in"] as const).flatMap((direction) =>
      (Object.keys(transferStatuses) as TransferStatus[]).flatMap((status) =>
        (
          [
            [null, null],
            [new Date(), null],
            // Only one that became Available can be a Misdelivery.
            [new Date(), new Date()],
          ] as const
        ).map(
          ([availableAt, misdeliveryAt]) =>
            [direction, status, availableAt, misdeliveryAt] as const,
        ),
      ),
    );
    const id = await sent(member, secret);
    for (const [direction, status, availableAt, misdeliveryAt] of cases) {
      await db
        .updateTable("transfers")
        .set({
          direction,
          status,
          availableAt,
          misdeliveryAt,
          misdeliveryBy: misdeliveryAt && testUser,
          misdeliveryReason: misdeliveryAt && "wrong_file",
        })
        .where("id", "=", id)
        .execute();

      const page = await member.readTransfer(id);
      const listed = await member.listEverything({ words: "secret" });
      const title = status === "erased" ? null : page?.title;
      expect(listed.found, `${direction} ${status} ${misdeliveryAt}`).toBe(
        title ? 1 : 0,
      );
      expect((await member.listEverything()).found).toBe(page ? 1 : 0);
    }
  });
});
