import { testDb } from "@poc/db/testing";
import { expectNoToast, findToast } from "@poc/ui/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, Outlet } from "react-router";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../test/events.ts";
import { contextOf, location, renderAt } from "../test/render";
import PayRunNotes, { action, loader } from "./pay-run-notes";

const db = await testDb<DB>();

const ownerGrants = { "account:01KH0000000000000000000AC1": ["owner"] };

async function aPayRun() {
  const schedule = scheduleRecord({ payGroupId: testId("P") });
  await receive(db, scheduleEvent(schedule));
  const track = trackDataOf(db);
  for (const { id } of await track.listPayRuns()) {
    if ((await track.readPayRun(id))?.scheduleId === schedule.id) return id;
  }
  throw new Error("Not received");
}

async function addNote(text: string) {
  fireEvent.change(await screen.findByLabelText("Add a Note"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add Note" }));
}

const notesOn = async (id: string) =>
  (await trackDataOf(db).listPayRunNotes(id))?.notes;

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
    expect(await screen.findByText("No Notes yet")).toBeVisible();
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
    await waitFor(() =>
      expect(screen.getByLabelText("Add a Note")).toHaveValue(""),
    );
    expect((await trackDataOf(db).listPayRunNotes(id))?.notes[0]?.text).toBe(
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

    expect(await screen.findByText("Enter a Note")).toBeVisible();
    expect(await notesOn(id)).toEqual([]);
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
      data: { errors: { text: "Enter a Note" }, values: { text: " " } },
    });
    expect(long).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { text: "Keep the Note to 2,000 characters or fewer" },
      },
    });
    expect(await notesOn(id)).toEqual([]);
  });

  it("is not found, and adds nothing, for anyone but an Administrator", async () => {
    const id = await aPayRun();
    const context = contextOf({ db, grants: ownerGrants });

    await expect(
      loader({
        request: new Request(`http://track.test/pay-runs/${id}/notes`),
        url: new URL(`http://track.test/pay-runs/${id}/notes`),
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
    expect(await notesOn(id)).toEqual([]);
  });

  it("says in a toast that it's added, and to what", async () => {
    const id = await aPayRun();
    renderAt(`/pay-runs/${id}/notes`, { db });

    await addNote("Bank confirmed");

    const { textContent: name } = await screen.findByRole("heading", {
      level: 2,
    });
    expect(await findToast("status")).toHaveTextContent(
      `Added the Note to ${name}`,
    );
  });

  it("says so, keeping what was typed, when adding one fails", async () => {
    const id = await aPayRun();
    renderAt(`/pay-runs/${id}/notes`, {
      db,
      onAction: () => {
        throw new TypeError("Failed to fetch");
      },
    });

    await addNote("Bank confirmed");

    expect(await findToast("alert")).toHaveTextContent(
      /^Couldn’t add the Note to .+: something went wrong\. Try again\.$/,
    );
    expect(screen.getByLabelText("Add a Note")).toHaveValue("Bank confirmed");
  });

  it("says why in place, not in a toast, when the server refuses one", async () => {
    const id = await aPayRun();
    renderAt(`/pay-runs/${id}/notes`, {
      db,
      onAction: () => ({
        errors: { text: "Enter a Note" },
        values: { text: "?" },
      }),
    });

    await addNote("?");

    expect(await screen.findByText("Enter a Note")).toBeVisible();
    await expectNoToast();
  });

  it("pages its Notes, and goes back to the first to show one added", async () => {
    const id = await aPayRun();
    const track = trackDataOf(db);
    for (let note = 1; note <= 11; note++) {
      await track.addPayRunNote(id, { text: `Note ${note}` });
    }
    renderAt(`/pay-runs/${id}/notes?view=all`, { db });
    const shown = async () =>
      within(await screen.findByRole("list", { name: "Notes" }))
        .getAllByRole("listitem")
        .map((note) => note.querySelector("p")!.textContent);
    expect(await shown()).toHaveLength(10);

    const pager = screen.getByRole("navigation", { name: "Notes pages" });
    expect(pager).toHaveTextContent("1 to 10 of 11");
    fireEvent.click(within(pager).getByRole("link", { name: /next/i }));
    await waitFor(async () => expect(await shown()).toEqual(["Note 1"]));
    expect(location()).toBe(`/pay-runs/${id}/notes?view=all&notes-page=2`);

    await addNote("Newest");
    await waitFor(async () => expect((await shown())[0]).toBe("Newest"));
    expect(location()).toBe(`/pay-runs/${id}/notes?view=all`);
  });

  it("starts the next Pay run's Notes at their first page", async () => {
    const id = await aPayRun();
    renderAt(`/pay-runs/${id}/notes?view=all&notes-page=2&changes-page=3`, {
      db,
    });

    await screen.findByLabelText("Add a Note");
    const links = within(
      screen.getByRole("region", { name: "Pay runs" }),
    ).getAllByRole("link");
    const rows = links
      .map((link) => link.getAttribute("href")!)
      .filter((href) => /^\/pay-runs\/[^/?]+\?/.test(href));
    expect(rows).not.toEqual([]);
    for (const href of rows) expect(href).not.toMatch(/(notes|changes)-page/);
  });

  it("shows no form to a User who may not add one", async () => {
    const Stub = createRoutesStub([
      {
        Component: () => <Outlet context={{ manages: false }} />,
        children: [
          {
            path: "/",
            Component: PayRunNotes as never,
            loader: () => ({
              notes: [
                {
                  id: "1",
                  by: { name: "Ana" },
                  at: new Date("2027-01-04T09:00:00Z"),
                  text: "For good",
                },
              ],
              page: 1,
              pages: 1,
              size: 10,
              total: 1,
            }),
            HydrateFallback: () => null,
          },
        ],
      },
    ]);
    render(<Stub />);

    expect(await screen.findByText("For good")).toBeVisible();
    expect(screen.queryByLabelText("Add a Note")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add Note" })).toBeNull();
  });
});
