// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { noFilters } from "../lib/everything.ts";
import {
  filesDataOf,
  legalEntityId,
  memberGrants,
  sent,
  teamId,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const storage = await testStorage();
const member = filesDataOf(db, storage);
const administrator = filesDataOf(db, storage, {
  grants: administratorGrants(),
});
const portugal = filesDataOf(db, storage, {
  grants: memberGrants("Portugal Payroll Team"),
  user: { id: "auth0|pia", name: "Pia", email: "pia@example.com" },
});

const id = await sent(member, {
  title: "November pay",
  message: "For Oliver alone",
});

describe("a Transfer", () => {
  it("is opened by its team's members", async () => {
    expect(await member.readTransfer(id)).toMatchObject({
      opens: true,
      message: "For Oliver alone",
    });
  });

  it("is seen by an Administrator who isn't one, without its message", async () => {
    const seen = await administrator.readTransfer(id);

    expect(seen).toMatchObject({
      opens: false,
      title: "November pay",
      status: "checking",
      message: null,
    });
    expect(JSON.stringify(seen)).not.toContain("For Oliver alone");
  });

  it("isn't there for anyone else", async () => {
    expect(await portugal.readTransfer(id)).toBeUndefined();
    expect(await member.readTransfer("nothing")).toBeUndefined();
  });

  it("is never refused because FGA didn't answer", async () => {
    const asking = filesDataOf(db, storage, { unavailable: true });

    await expect(asking.readTransfer(id)).rejects.toThrow(FgaUnavailable);
  });
});

/** What someone's list has, but for the seeded File requests. */
const listed = async (files: typeof member, page?: number) =>
  files.listEverything({
    filters: { ...noFilters, types: ["sent", "received"] },
    page,
  });

describe("the Transfers listed", () => {
  it("are the User's teams', and every one for an Administrator", async () => {
    const names = async (files: typeof member) =>
      (await listed(files)).entries.map(({ title }) => title);

    expect(await names(member)).toEqual(["November pay"]);
    expect(await names(administrator)).toEqual(["November pay"]);
    expect(await names(portugal)).toEqual([]);
  });

  it("come newest first, a page at a time, with no message", async () => {
    for (let i = 1; i <= 10; i++) await sent(member, { title: `No. ${i}` });

    const first = await listed(member);
    expect(first).toMatchObject({ page: 1, pages: 2 });
    expect(first.entries.map(({ title }) => title)).toEqual(
      Array.from({ length: 10 }, (_, i) => `No. ${10 - i}`),
    );
    expect(JSON.stringify(first)).not.toContain("message");
    expect((await listed(member, 9)).entries.map(({ title }) => title)).toEqual(
      ["November pay"],
    );
  });
});

describe("a Legal Entity that changes team", () => {
  it("takes what was sent about it along", async () => {
    await owner
      .updateTable("legalEntityCopies")
      .set({ operationsTeamId: teamId("Portugal Payroll Team") })
      .where("id", "=", legalEntityId("Acme Construction Ltd"))
      .execute();

    expect(await portugal.readTransfer(id)).toMatchObject({ opens: true });
    expect(await member.readTransfer(id)).toBeUndefined();
  });
});
