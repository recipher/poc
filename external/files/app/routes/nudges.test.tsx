import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { useNudges } from "@poc/nudge/react-router";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useRevalidator } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { available } from "../test/checked";
import {
  asked,
  filesDataOf,
  oliver,
  ownGrants,
  person,
  sent,
  teamId,
} from "../test/data";
import { renderAt } from "../test/render";
import { testStorage } from "../test/storage";

// Files' pages hear Nudges about Transfers and File requests, by id alone
// (ADRs 0068, 0117): a page of one, for that one, and every list for any.
// What each then shows is read again, as whoever has it open.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const storage = await testStorage();
const staff = { db, storage };
const olivia = filesDataOf(db, storage);
const oliversOwn = {
  ...staff,
  user: person("Oliver"),
  grants: ownGrants("Oliver Bennett"),
};

/** What hearing a Nudge does: reads the open page's loaders again. */
let nudge: () => void;
beforeEach(async () => {
  vi.mocked(useNudges)
    .mockReset()
    .mockImplementation(() => {
      const { revalidate } = useRevalidator();
      nudge = () => act(() => void revalidate());
    });
  for (const table of [
    "transferOpeners",
    "transferFiles",
    "transfers",
    "fileRequests",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
});

/** Moves Oliver's Legal Entity to the team `name`. */
const operatedBy = (name: string) =>
  owner
    .updateTable("legalEntityCopies")
    .set({ operationsTeamId: teamId(name) })
    .where("id", "=", oliver.legalEntityId)
    .execute();

const any = { kinds: ["transfer", "file-request"] };
const openRequest = {
  ...oliver,
  title: "October hours",
  kinds: ["payslip" as const],
  dueOn: null,
};

describe("which Nudges a page listens for", () => {
  it.each([
    ["/", staff],
    ["/everything", staff],
    [`/counterparties/worker/${oliver.counterparty.id}`, staff],
    ["/your-files", oliversOwn],
  ])("is any, on %o", async (url, as) => {
    await sent(olivia, { title: "Payslip" });
    renderAt(url, as);

    await waitFor(() => expect(useNudges).toHaveBeenCalledWith(any));
  });

  it("is any Transfer's, on an Administrator's Misdeliveries", async () => {
    renderAt("/misdeliveries", { ...staff, grants: administratorGrants() });

    await waitFor(() =>
      expect(useNudges).toHaveBeenCalledWith({ kinds: ["transfer"] }),
    );
  });

  it("is its own alone, on a record's page", async () => {
    const id = await sent(olivia, { title: "Payslip" });
    const request = await asked(olivia, openRequest);

    renderAt(`/transfers/${id}`, staff);
    await screen.findByRole("heading", { name: "Payslip" });
    expect(useNudges).toHaveBeenLastCalledWith({ kinds: ["transfer"], id });

    renderAt(`/requests/${request}`, staff);
    await screen.findByRole("heading", { name: "October hours" });
    expect(useNudges).toHaveBeenLastCalledWith({
      kinds: ["file-request"],
      id: request,
    });
  });
});

describe("a page that hears one", () => {
  it("shows what's new to whoever may see it, and nothing of anyone else's", async () => {
    await available(db, storage, { title: "First payslip" });
    renderAt("/your-files", oliversOwn);
    await screen.findByRole("article", { name: "First payslip" });

    // One that's still Checking, and one that's now theirs.
    await sent(olivia, { title: "Not theirs yet" });
    await available(db, storage, { title: "Second payslip" });
    nudge();

    expect(
      await screen.findByRole("article", { name: "Second payslip" }),
    ).toBeVisible();
    expect(screen.queryByText("Not theirs yet")).toBeNull();
  });

  it("says Not found once the User may no longer see it", async () => {
    const id = await sent(olivia, { title: "Payslip" });
    renderAt(`/transfers/${id}`, staff);
    await screen.findByRole("heading", { name: "Payslip" });

    await operatedBy("Portugal Payroll Team");
    nudge();

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Payslip" })).toBeNull(),
    );
    await operatedBy("UK Payroll Team");
  });

  it("keeps what's typed in an open dialog", async () => {
    const { id } = await available(db, storage, { title: "Payslip" });
    renderAt(`/transfers/${id}`, staff);
    fireEvent.click(await screen.findByRole("button", { name: "Recall" }));
    const note = within(await screen.findByRole("dialog")).getByRole(
      "textbox",
      { name: "Note (optional)" },
    );
    fireEvent.change(note, { target: { value: "Wrong month" } });

    await db
      .updateTable("transfers")
      .set({ title: "Payslip, renamed" })
      .where("id", "=", id)
      .execute();
    nudge();

    await screen.findByRole("heading", {
      name: "Payslip, renamed",
      hidden: true,
    });
    expect(note).toBeVisible();
    expect(note).toHaveValue("Wrong month");
  });

  it("searches Everything again for the same words", async () => {
    await sent(olivia, { title: "October payslip" });
    await sent(olivia, { title: "Report" });
    renderAt("/everything", staff);
    await screen.findByRole("link", { name: "Report" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
      target: { value: "payslip" },
    });
    await screen.findByText("1 found.");

    await sent(olivia, { title: "November payslip" });
    nudge();

    expect(
      await screen.findByRole("link", { name: "November payslip" }),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Report" })).toBeNull();
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue(
      "payslip",
    );
  });
});
