// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { testUser, trackDataOf } from "../test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../test/events.ts";
import { receive } from "./receive.server.ts";

// The Notes Administrators keep on a Pay run: append-only plain text, each
// with its Author and time, newest first, kept from everyone else. Adding
// one is no Change.

const db = await testDb<DB>();
const administrator = trackDataOf(db);

/** An Account Owner's grants on their Account. */
const ownerGrants = { "account:01KH0000000000000000000AC1": ["owner"] };

/** A Pay run received from a Live Schedule: its id. */
async function aPayRun() {
  const schedule = scheduleRecord({ payGroupId: testId("P") });
  await receive(db, scheduleEvent(schedule));
  for (const { id } of await administrator.listPayRuns()) {
    if ((await administrator.readPayRun(id))?.scheduleId === schedule.id) {
      return id;
    }
  }
  throw new Error("Not received");
}

describe("Notes", () => {
  it("reads back a Note an Administrator adds, first, with its Author and time", async () => {
    const id = await aPayRun();
    const before = new Date();

    await administrator.addPayRunNote(id, { text: "Waiting on the bank" });
    const added = await administrator.addPayRunNote(id, {
      text: "Bank confirmed\nfunds sent",
    });

    const notes = (await administrator.listPayRunNotes(id))?.notes;
    expect(notes?.map(({ text }) => text)).toEqual([
      "Bank confirmed\nfunds sent",
      "Waiting on the bank",
    ]);
    expect(added).toEqual({ ok: true, note: notes?.[0] });
    expect(notes?.[0].by).toEqual(testUser);
    expect(notes?.[0].at.getTime()).toBeGreaterThanOrEqual(
      before.getTime() - 1000,
    );
  });

  it("gives a page of them, and the last for a page past the end", async () => {
    const id = await aPayRun();
    for (let note = 1; note <= 11; note++) {
      await administrator.addPayRunNote(id, { text: `Note ${note}` });
    }

    const first = await administrator.listPayRunNotes(id);
    expect(first).toMatchObject({ page: 1, pages: 2, size: 10, total: 11 });
    expect(first?.notes.map(({ text }) => text)).toEqual(
      [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((note) => `Note ${note}`),
    );
    const past = await administrator.listPayRunNotes(id, { page: 9 });
    expect(past).toMatchObject({ page: 2, pages: 2, size: 10, total: 11 });
    expect(past?.notes.map(({ text }) => text)).toEqual(["Note 1"]);
  });

  it("keeps each Pay run's Notes to itself", async () => {
    const one = await aPayRun();
    const other = await aPayRun();

    await administrator.addPayRunNote(one, { text: "Only here" });

    expect((await administrator.listPayRunNotes(other))?.notes).toEqual([]);
  });

  it("writes no Change to the Pay run's History", async () => {
    const id = await aPayRun();
    const before = await administrator.readPayRunHistory(id);

    await administrator.addPayRunNote(id, { text: "No Change" });

    expect(await administrator.readPayRunHistory(id)).toEqual(before);
    expect((await administrator.readPayRun(id))?.scheduleNumber).toBe(1);
  });

  it("neither shows nor adds Notes for anyone but an Administrator", async () => {
    const id = await aPayRun();
    await administrator.addPayRunNote(id, { text: "Internal" });
    const owner = trackDataOf(db, { grants: ownerGrants });

    expect(await owner.listPayRunNotes(id)).toBeUndefined();
    expect(await owner.addPayRunNote(id, { text: "Mine" })).toEqual({
      ok: false,
      failure: "notPermitted",
    });
    expect(
      (await administrator.listPayRunNotes(id))?.notes.map(({ text }) => text),
    ).toEqual(["Internal"]);
  });

  it("asks FGA live before adding one, so a former Administrator FGA's reads still grant can't", async () => {
    const id = await aPayRun();
    const former = trackDataOf(db, {
      grants: {},
      stale: administratorGrants(),
    });

    expect(await former.addPayRunNote(id, { text: "Too late" })).toEqual({
      ok: false,
      failure: "notPermitted",
    });
    expect((await administrator.listPayRunNotes(id))?.notes).toEqual([]);
  });

  it("adds no Note to, and lists none of, a Pay run Track doesn't hold", async () => {
    const missing = testId("R");

    expect(await administrator.listPayRunNotes(missing)).toBeUndefined();
    expect(await administrator.addPayRunNote(missing, { text: "?" })).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("fails closed when FGA doesn't answer", async () => {
    const id = await aPayRun();
    const unanswered = trackDataOf(db, { unavailable: true });

    await expect(unanswered.listPayRunNotes(id)).rejects.toThrow(
      FgaUnavailable,
    );
    await expect(
      unanswered.addPayRunNote(id, { text: "Lost" }),
    ).rejects.toThrow(FgaUnavailable);
  });
});
