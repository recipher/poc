import { testDb } from "@poc/db/testing";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  counterparty,
  filesDataOf,
  legalEntityId,
  ownGrants,
  person,
  sent,
} from "../test/data";
import { contextOf, location, renderAt } from "../test/render";
import { testStorage } from "../test/storage";
import { action, loader, meta } from "./everything";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const storage = await testStorage();
const staff = { db, storage };
const files = filesDataOf(db, storage);

beforeEach(async () => {
  for (const table of [
    "transferOpeners",
    "transferFiles",
    "transfers",
    "fileRequests",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
});

const toAcme = {
  legalEntityId: legalEntityId("Acme Construction Ltd"),
  counterparty: counterparty("Acme Construction"),
};

const found = (name: string) => screen.findByRole("link", { name });
const gone = (name: string) =>
  waitFor(() => expect(screen.queryByRole("link", { name })).toBeNull());
const chips = () => {
  const list = screen.queryByRole("list", { name: "Filters in use" });
  return list
    ? within(list)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent)
    : [];
};
const search = (words: string) =>
  fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
    target: { value: words },
  });

afterEach(() => vi.unstubAllGlobals());

describe("everything", () => {
  it("is titled by nothing in it", () => {
    expect(meta()).toEqual([{ title: "Everything" }]);
  });

  it("says when nothing has been sent or asked for", async () => {
    renderAt("/everything", staff);

    expect(
      await screen.findByText("No Transfers or File requests yet"),
    ).toBeVisible();
  });

  it("sends anyone but our staff to their own page", async () => {
    renderAt("/everything", {
      ...staff,
      user: person("Oliver"),
      grants: ownGrants("Oliver Bennett"),
    });

    await waitFor(() => expect(location()).toBe("/your-files"));
  });

  it("filters from its headings, in the address, which lasts when a record is opened", async () => {
    const id = await sent(files, { title: "Payslip" });
    await sent(files, { title: "Report", recipient: toAcme });
    renderAt("/everything", staff);
    await found("Report");

    expect(
      screen.getByRole("button", { name: "Filter by Legal Entity" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Filter by who" }));
    fireEvent.change(
      await screen.findByRole("textbox", { name: "Search by name or email" }),
      { target: { value: "oliver" } },
    );
    const choices = within(screen.getByRole("group", { name: "Who" }));
    expect(choices.getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.click(choices.getByRole("checkbox"));

    await gone("Report");
    const filtered = `/everything?who=${encodeURIComponent(
      `worker:${counterparty("Oliver Bennett").id}`,
    )}`;
    expect(decodeURIComponent(location())).toBe(decodeURIComponent(filtered));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(
      screen.getByRole("button", { name: "Filter by who, 1 chosen" }),
    ).toBeVisible();
    expect(chips()).toEqual(["Who: Oliver Bennett"]);

    fireEvent.click(await found("Payslip"));
    await screen.findByRole("heading", { name: "Payslip" });
    expect(location()).toContain(`/transfers/${id}?`);
    fireEvent.click(await found("Everything"));

    await screen.findByRole("table", { name: "Everything" });
    expect(decodeURIComponent(location())).toBe(decodeURIComponent(filtered));
    expect(screen.queryByRole("link", { name: "Report" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await found("Report");
    expect(location()).toBe("/everything");
    expect(chips()).toEqual([]);
  });

  it("takes one column's filters off by its chip", async () => {
    await sent(files, { title: "Payslip" });
    await sent(files, { title: "Report", recipient: toAcme });
    const acme = `account:${toAcme.counterparty.id}`;
    renderAt(`/everything?type=sent,asked&who=${acme}`, staff);
    await found("Report");
    expect(chips()).toEqual(["Type: Sent, Asked", "Who: Acme Construction"]);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Remove filter: Who: Acme Construction",
      }),
    );
    await found("Payslip");
    expect(chips()).toEqual(["Type: Sent, Asked"]);
    expect(decodeURIComponent(location()!)).toBe("/everything?type=sent,asked");
  });

  it("has the same filters in one panel on a phone", async () => {
    vi.stubGlobal("innerWidth", 390);
    await sent(files, { title: "Payslip" });
    await sent(files, { title: "Report", recipient: toAcme });
    renderAt("/everything", staff);
    await found("Report");

    // It learns that it's on a phone in an effect.
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const panel = within(
      await screen.findByRole("dialog", { name: "Filter everything" }),
    );
    expect(
      panel
        .getAllByRole("group")
        .map(
          (each) =>
            document.getElementById(each.getAttribute("aria-labelledby")!)!
              .textContent,
        ),
    ).toEqual(["Type", "Who", "Legal Entity", "Status"]);
    fireEvent.click(
      within(panel.getByRole("group", { name: "Who" })).getByRole("checkbox", {
        name: /^Oliver Bennett/,
      }),
    );

    await waitFor(() => expect(location()).toContain("who="));
  });

  it("keeps every box ticked in quick succession", async () => {
    await sent(files, { title: "Payslip" });
    await sent(files, { title: "Report", recipient: toAcme });
    renderAt("/everything", staff);
    await found("Report");
    fireEvent.click(screen.getByRole("button", { name: "Filter by who" }));
    const boxes = await screen.findAllByRole("checkbox");
    for (const box of boxes) {
      fireEvent.click(box);
      expect(box).toBeChecked();
    }

    await waitFor(() =>
      expect(decodeURIComponent(location())).toMatch(/who=\w+:\w+,\w+:\w+$/),
    );
  });

  it("searches as someone types, with none of it in the address", async () => {
    for (let i = 0; i < 11; i++) await sent(files, { title: `Payslip ${i}` });
    await sent(files, { title: "Report", recipient: toAcme });
    renderAt("/everything", staff);
    await found("Report");

    search("payslip");
    await gone("Report");
    expect(await screen.findByText("11 found.")).toBeVisible();
    expect(location()).toBe("/everything");

    // Its next page is the search's.
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    await found("Payslip 0");
    expect(screen.queryByRole("link", { name: "Payslip 10" })).toBeNull();
    expect(location()).toBe("/everything");

    search("nobody");
    expect(
      await screen.findByText("No Transfers or File requests match"),
    ).toBeVisible();
    expect(screen.getByText("You searched for “nobody”.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Filter by who" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("region", { name: "Everything" })).toHaveFocus();
    await found("Report");
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });
});

describe("what the server sends", () => {
  const args = (url: string, init?: RequestInit) =>
    ({
      url: new URL(url, "http://localhost:3000"),
      request: new Request(new URL(url, "http://localhost:3000"), init),
      context: contextOf(staff),
      params: {},
    }) as never;

  it("searches only by what's posted, never by an address", async () => {
    await sent(files, { title: "Payslip" });

    const asked = await loader(args("/everything?words=nothing&q=nothing"));
    expect(asked.listed.found).toBe(1);
    const posted = await action(
      args("/everything", {
        method: "POST",
        body: new URLSearchParams({ words: "nothing" }),
      }),
    );
    expect(posted).toMatchObject({ words: "nothing", listed: { found: 0 } });
  });
});
