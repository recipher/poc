import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../test/events.ts";
import { contextOf, location, renderAt } from "../test/render";
import { action, loader } from "./pay-run-notes";

// A Pay run's Notes tab, for Administrators alone: the "Add note" box above
// its Notes, newest first, each with its Author and time, never edited or
// removed.

const db = await testDb<DB>();

/** An Account Owner's grants on their Account. */
const ownerGrants = { "account:01KH0000000000000000000AC1": ["owner"] };

/** A Pay run received from a Live Schedule: its id. */
async function aPayRun() {
  const schedule = scheduleRecord({ payGroupId: testId("P") });
  await receive(db, scheduleEvent(schedule));
  const track = trackDataOf(db);
  for (const { id } of await track.listPayRuns()) {
    if ((await track.readPayRun(id))?.scheduleId === schedule.id) return id;
  }
  throw new Error("Not received");
}

/** Types `text` in the Add note box and adds it. */
async function addNote(text: string) {
  fireEvent.change(await screen.findByLabelText("Add a note"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
}

/** A form posting `text`, as the Add note box sends it. */
function posting(text: string, id: string) {
  return new Request(`http://track.test/pay-runs/${id}/notes`, {
    method: "POST",
    body: new URLSearchParams({ text }),
  });
}

describe("a Pay run's Notes tab", () => {
  it("follows Milestones in the Pay run's tabs, at its own address", async () => {
    const id = await aPayRun();
    renderAt(`/pay-runs/${id}`, { db });

    const tabs = await screen.findByRole("navigation", { name: "Pay run" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Milestones", "Notes", "Changes"]);

    fireEvent.click(within(tabs).getByRole("link", { name: "Notes" }));

    await waitFor(() => expect(location()).toBe(`/pay-runs/${id}/notes`));
    expect(
      within(tabs).getByRole("link", { current: "page" }),
    ).toHaveTextContent("Notes");
    expect(await screen.findByText("No notes yet.")).toBeVisible();
  });

  it("reads back a Note an Administrator adds, first, with its Author and time", async () => {
    const id = await aPayRun();
    await trackDataOf(db).addPayRunNote(id, { text: "Waiting on the bank" });
    renderAt(`/pay-runs/${id}/notes`, { db });

    await addNote("  Bank confirmed\nfunds sent  ");

    const notes = await screen.findByRole("list", { name: "Notes" });
    await waitFor(() =>
      expect(within(notes).getAllByRole("listitem")).toHaveLength(2),
    );
    const [first, second] = within(notes).getAllByRole("listitem");
    expect(first).toHaveTextContent("A User");
    expect(within(first).getByText(/Bank confirmed/)).toHaveTextContent(
      "Bank confirmed funds sent",
    );
    expect(within(first).getByRole("time")).toHaveAttribute("dateTime");
    expect(second).toHaveTextContent("Waiting on the bank");
    // The box starts again, empty.
    await waitFor(() =>
      expect(screen.getByLabelText("Add a note")).toHaveValue(""),
    );
    // Kept trimmed, its line break kept.
    expect((await trackDataOf(db).listPayRunNotes(id))?.[0].text).toBe(
      "Bank confirmed\nfunds sent",
    );
  });

  it("offers no way to edit or delete a Note", async () => {
    const id = await aPayRun();
    await trackDataOf(db).addPayRunNote(id, { text: "For good" });
    renderAt(`/pay-runs/${id}/notes`, { db });

    const notes = await screen.findByRole("list", { name: "Notes" });
    expect(within(notes).queryAllByRole("button")).toEqual([]);
    expect(within(notes).queryAllByRole("textbox")).toEqual([]);
  });

  it("adds no blank Note, saying why", async () => {
    const id = await aPayRun();
    renderAt(`/pay-runs/${id}/notes`, { db });

    await addNote("   ");

    expect(await screen.findByText("Enter a note")).toBeVisible();
    expect(await trackDataOf(db).listPayRunNotes(id)).toEqual([]);
  });

  it("refuses a blank or too long Note on the server too, keeping what was typed", async () => {
    const id = await aPayRun();
    const context = contextOf({ db });

    const blank = await action({
      request: posting(" ", id),
      params: { payRunId: id },
      context,
    } as never);
    const long = await action({
      request: posting("x".repeat(2001), id),
      params: { payRunId: id },
      context,
    } as never);

    expect(blank).toMatchObject({
      init: { status: 400 },
      data: { errors: { text: "Enter a note" }, values: { text: " " } },
    });
    expect(long).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { text: "Keep the note to 2,000 characters or fewer" },
      },
    });
    expect(await trackDataOf(db).listPayRunNotes(id)).toEqual([]);
  });

  it("is not found, and adds nothing, for anyone but an Administrator", async () => {
    const id = await aPayRun();
    const context = contextOf({ db, grants: ownerGrants });

    await expect(
      loader({
        request: new Request(`http://track.test/pay-runs/${id}/notes`),
        params: { payRunId: id },
        context,
      } as never),
    ).rejects.toMatchObject({ init: { status: 404 } });
    await expect(
      action({
        request: posting("Mine", id),
        params: { payRunId: id },
        context,
      } as never),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await trackDataOf(db).listPayRunNotes(id)).toEqual([]);
  });
});
