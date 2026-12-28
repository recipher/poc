// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants } from "@poc/fga/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { TransferSide } from "../lib/transfers.ts";
import { available } from "../test/checked.ts";
import { filesDataOf, oliver, teamId } from "../test/data.ts";
import { emailChanged } from "../test/events.ts";
import { testStorage } from "../test/storage.ts";
import { recordUse } from "./people.server.ts";
import type { PersonDownloads } from "./person-downloads.server.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();
const storage = await testStorage();

const alice = filesDataOf(db, storage, { grants: administratorGrants() });
const from = { networkAddress: "203.0.113.7", browser: "Firefox/150" };

/** Someone on both sides of every Transfer here. */
const person = (name: string) => ({
  id: `auth0|${name}`,
  name,
  email: `${name}@example.com`,
});
type Person = ReturnType<typeof person>;

/** `user` downloads a file at `at`, as a request of theirs does it. */
async function download(
  user: Person,
  fileId: string,
  { at, side = "operations_team" }: { at?: string; side?: TransferSide } = {},
) {
  if (at) vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) });
  await recordUse(db, user);
  const files = filesDataOf(db, storage, {
    user,
    grants: {
      [`operations_team:${teamId("UK Payroll Team")}`]: ["can_exchange_files"],
      [`worker:${oliver.counterparty.id}`]: ["can_exchange_files"],
    },
  });
  const answer = await files.download({ fileId, side }, from);
  vi.useRealTimers();
  if (!answer.ok) throw new Error(answer.failure);
}

const moves = (
  { id: userId }: Person,
  before: string,
  after: string,
  hour: number,
) =>
  receive(
    db,
    emailChanged({
      userId,
      from: before,
      to: after,
      at: `2026-12-05T${hour}:00:00.000Z`,
    }),
  );

/** What a lookup answers, which must have been permitted. */
function permitted<T>(answer: { ok: true; value: T } | { ok: false }): T {
  if (!answer.ok) throw new Error("Not permitted");
  return answer.value;
}

const found = async (email: string) => {
  const people = permitted(await alice.findPeople(email));
  return people.map(({ id }) => id);
};

const lookUp = async (
  { id }: Person,
  asked: { from?: string; to?: string; page?: number } = {},
): Promise<PersonDownloads | undefined> =>
  permitted(await alice.personDownloads({ personId: id, ...asked }));

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("finding a person", () => {
  it("goes by the email they have now, however it's typed", async () => {
    const ann = person("ann");
    await recordUse(db, ann);

    expect(permitted(await alice.findPeople(" Ann@Example.com "))).toEqual([
      ann,
    ]);
    expect(await found("nobody@example.com")).toEqual([]);
  });

  it("goes by every email they've had, through several changes", async () => {
    const bo = person("bo");
    await recordUse(db, bo);
    await moves(bo, bo.email, "bo@two.test", 10);
    await moves(bo, "bo@two.test", "bo@three.test", 11);
    // A Session with an email Settings never told Files of.
    await recordUse(db, { ...bo, email: "bo@four.test" });

    for (const email of [
      bo.email,
      "bo@two.test",
      "bo@three.test",
      "bo@four.test",
    ]) {
      expect(await found(email), email).toEqual([bo.id]);
    }
  });

  it("goes by the emails of changes that arrive out of order", async () => {
    const cy = person("cy");
    await recordUse(db, { ...cy, email: "cy@three.test" });
    await moves(cy, "cy@two.test", "cy@three.test", 11);
    await moves(cy, "cy@one.test", "cy@two.test", 10);

    expect(await found("cy@one.test")).toEqual([cy.id]);
    expect(permitted(await alice.findPeople("cy@one.test"))).toMatchObject([
      { email: "cy@three.test" },
    ]);
  });

  it("goes by the email a Download was made under, when nothing else has it", async () => {
    const dee = person("dee");
    const { files } = await available(db, storage);
    await download({ ...dee, email: "Dee@Kept.test" }, files["payslip.pdf"]!);
    await db
      .updateTable("people")
      .set({ email: "dee@now.test", knownEmails: [] })
      .where("id", "=", dee.id)
      .execute();

    expect(await found("dee@kept.test")).toEqual([dee.id]);
  });

  it("gives everyone who has had an email that passed from one to another", async () => {
    const eve = person("eve");
    const eva = person("eva");
    await recordUse(db, eve);
    await moves(eve, eve.email, "eve@new.test", 10);
    await recordUse(db, { ...eva, email: eve.email });

    expect((await found(eve.email)).sort()).toEqual([eva.id, eve.id]);
  });
});

describe("a person's Downloads", () => {
  it("are of every Transfer, under every email, newest first", async () => {
    const fay = person("fay");
    const sentOne = await available(db, storage, { title: "November" });
    const received = await available(db, storage, {
      title: "Hours",
      received: true,
    });
    await download(fay, sentOne.files["payslip.pdf"]!, {
      at: "2026-12-01T09:00:00Z",
      side: "counterparty",
    });
    await moves(fay, fay.email, "fay@new.test", 10);
    await download(
      { ...fay, email: "fay@new.test" },
      received.files["payslip.pdf"]!,
      { at: "2026-12-06T09:00:00Z" },
    );
    await download(person("someone-else"), sentOne.files["payslip.pdf"]!);

    expect(await lookUp(fay)).toEqual({
      person: { ...fay, email: "fay@new.test" },
      downloads: [
        {
          id: expect.any(String),
          at: new Date("2026-12-06T09:00:00Z"),
          side: "operations_team",
          email: "fay@new.test",
          file: "payslip.pdf",
          transfer: {
            id: received.id,
            title: "Hours",
            counterpartyType: "worker",
          },
          from,
        },
        {
          id: expect.any(String),
          at: new Date("2026-12-01T09:00:00Z"),
          side: "counterparty",
          email: fay.email,
          file: "payslip.pdf",
          transfer: {
            id: sentOne.id,
            title: "November",
            counterpartyType: "worker",
          },
          from,
        },
      ],
      page: 1,
      pages: 1,
    });
  });

  it("keep within a range of UK days, both ends included", async () => {
    const gus = person("gus");
    const { files } = await available(db, storage);
    // In summer, when the UK's day starts at 23:00 UTC.
    const times = [
      "2026-06-30T22:59:00Z",
      "2026-06-30T23:00:00Z",
      "2026-07-02T22:59:00Z",
      "2026-07-02T23:00:00Z",
    ];
    for (const at of times) {
      await download(gus, files["payslip.pdf"]!, { at });
    }
    const within = async (range: { from?: string; to?: string }) =>
      (await lookUp(gus, range))!.downloads.map(({ at }) =>
        times.indexOf(at.toISOString().replace(".000", "")),
      );

    expect(await within({ from: "2026-07-01", to: "2026-07-02" })).toEqual([
      2, 1,
    ]);
    expect(await within({ from: "2026-07-01" })).toEqual([3, 2, 1]);
    expect(await within({ to: "2026-06-30" })).toEqual([0]);
  });

  it("come a page at a time", async () => {
    const hal = person("hal");
    const { files } = await available(db, storage);
    for (let minute = 10; minute < 21; minute++) {
      await download(hal, files["payslip.pdf"]!, {
        at: `2026-12-01T09:${minute}:00Z`,
      });
    }

    const first = (await lookUp(hal))!;
    const last = (await lookUp(hal, { page: 2 }))!;

    expect(first).toMatchObject({ page: 1, pages: 2 });
    expect(first.downloads).toHaveLength(10);
    expect(last.downloads.map(({ at }) => at)).toEqual([
      new Date("2026-12-01T09:10:00Z"),
    ]);
    expect(await lookUp(hal, { page: 9 })).toMatchObject({ page: 2 });
  });

  it("give no names once the Transfer is Erased", async () => {
    const ida = person("ida");
    const { id, files } = await available(db, storage);
    await download(ida, files["payslip.pdf"]!);
    await db
      .updateTable("transfers")
      .set({ status: "erased" })
      .where("id", "=", id)
      .execute();

    expect((await lookUp(ida))!.downloads).toMatchObject([
      { file: null, transfer: { id, title: null } },
    ]);
  });

  it("are none for someone who has made none, and nothing for nobody", async () => {
    const jo = person("jo");
    await recordUse(db, jo);

    expect(await lookUp(jo)).toMatchObject({ person: jo, downloads: [] });
    expect(await lookUp(person("never"))).toBeUndefined();
  });
});

describe("who may look someone up", () => {
  const refused = { ok: false, failure: "notPermitted" };

  it("is an Administrator alone, not an Operations team member", async () => {
    const kim = person("kim");
    await recordUse(db, kim);
    const olivia = filesDataOf(db, storage);

    expect(await alice.isAdministrator()).toBe(true);
    expect(await olivia.isAdministrator()).toBe(false);
    expect(await olivia.findPeople(kim.email)).toEqual(refused);
    expect(await olivia.personDownloads({ personId: kim.id })).toEqual(refused);
  });

  it("is never answered while FGA doesn't answer", async () => {
    const files = filesDataOf(db, storage, { unavailable: true });

    await expect(files.findPeople("x@example.com")).rejects.toThrow(
      FgaUnavailable,
    );
    await expect(files.personDownloads({ personId: "x" })).rejects.toThrow(
      FgaUnavailable,
    );
  });
});
