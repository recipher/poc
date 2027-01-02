import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { userContext } from "@poc/auth/react-router.server";
import { findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { useNudges } from "@poc/nudge/react-router";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createPoliciesData,
  policiesDataContext,
} from "../data/policies.server";
import { createEntitlementsData } from "../data/entitlements.server";
import { createTimeData, timeDataContext } from "../data/workers.server";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";
import { action } from "./policies-default";
import { noCarryOver } from "../lib/policies";

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const sanne = worker("Sanne Visser");

function open(url = "/policies/default") {
  renderAt(url, data, { email: alice.email, policies, entitlements });
}

const grid = async () =>
  within(await screen.findByRole("table", { name: "Default Policy" }));

const cell = async (name: string) =>
  (await grid()).findByRole("button", {
    name: new RegExp(`^${name}: `),
  });

/** The open dialog. */
const dialog = async () => within(await screen.findByRole("dialog"));

/** Adds a Type through Add a Type, as an Administrator would. */
async function addType(name: string, family: "Leave" | "Absence" = "Leave") {
  fireEvent.click(await screen.findByRole("button", { name: "Add a Type" }));
  const form = await dialog();
  fireEvent.change(form.getByRole("textbox", { name: "Name" }), {
    target: { value: name },
  });
  fireEvent.click(form.getByRole("radio", { name: family }));
  fireEvent.click(form.getByRole("button", { name: "Add" }));
}

/** Submits the open dialog's form with its Save button. */
async function save() {
  fireEvent.click((await dialog()).getByRole("button", { name: "Save" }));
}

describe("who may open the Default Policy", () => {
  it("shows an Administrator its grid, starting with the Leave year", async () => {
    open();

    expect(await cell("Leave year starts")).toHaveTextContent("1 January");
    const rows = (await grid()).getAllByRole("rowheader");
    expect(rows[0]).toHaveTextContent("Leave year starts");
  });

  it("listens for no Nudges", async () => {
    vi.mocked(useNudges).mockClear();
    open();

    await cell("Leave year starts");
    expect(useNudges).not.toHaveBeenCalled();
  });

  it("is Not permitted to anyone else, a Worker included", async () => {
    renderAt("/policies/default", data, {
      email: sanne.email,
      grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] },
      policies,
    });

    expect(
      await screen.findByRole("heading", { name: /not permitted/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("refuses a write by anyone FGA no longer says is an Administrator", async () => {
    const context = new RouterContextProvider();
    context.set(timeDataContext, data);
    context.set(policiesDataContext, policies);
    context.set(userContext, alice);
    // Reads that lag still say she is; a write asks afresh.
    context.set(fgaContext, fakeAsker({}, { stale: administratorGrants() }));
    const form = new FormData();
    form.set("intent", "add-type");
    form.set("typeName", "Sneaky leave");
    form.set("family", "leave");

    await expect(
      action({
        request: new Request("http://time.test/policies/default", {
          method: "POST",
          body: form,
        }),
        context,
        params: {},
      } as unknown as Parameters<typeof action>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect((await policies.listTypes()).map(({ name }) => name)).not.toContain(
      "Sneaky leave",
    );
  });
});

describe("adding a Type", () => {
  it("adds it under its Family, offered nowhere", async () => {
    open();

    await addType("Bereavement leave", "Absence");

    const added = await cell("Bereavement leave");
    expect(added).toHaveAccessibleName("Bereavement leave: Not offered");
    expect(screen.queryByRole("dialog")).toBeNull();
    const rows = (await grid()).getAllByRole("rowheader");
    const names = rows.map((row) => row.textContent);
    expect(
      names.findIndex((name) => name?.startsWith("Bereavement leave")),
    ).toBeGreaterThan(names.indexOf("Absence"));
  });

  it("says a name is needed, or taken, keeping the dialog open", async () => {
    await policies.addType({ name: "Carer’s leave", family: "leave" });
    open();

    await addType("  ");
    expect(
      await (await dialog()).findByText("Give the Type a name"),
    ).toBeVisible();

    fireEvent.change((await dialog()).getByRole("textbox", { name: "Name" }), {
      target: { value: "carer’s LEAVE" },
    });
    fireEvent.click((await dialog()).getByRole("button", { name: "Add" }));

    expect(
      await (
        await dialog()
      ).findByText("Another Type is already called Carer’s leave"),
    ).toBeVisible();
  });
});

describe("setting a Type in the Default", () => {
  it("starts a Leave Type from Leave's settings, and saves them all together", async () => {
    await policies.addType({ name: "Holiday leave", family: "leave" });
    open();

    fireEvent.click(await cell("Holiday leave"));
    const form = await dialog();
    expect(
      form.getByRole("checkbox", { name: "Needs approval in advance" }),
    ).toBeChecked();
    expect(
      form.getByRole("combobox", { name: "Backdating" }),
    ).toHaveTextContent("Not allowed");
    expect(form.getByRole("radio", { name: /^Per Leave year/ })).toBeChecked();
    expect(form.getByRole("spinbutton", { name: "Allowance" })).toHaveValue(20);
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "25.5" },
    });
    await save();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await cell("Holiday leave")).toHaveAccessibleName(
      "Holiday leave: 25.5 days a year, approval in advance, no backdating, nothing carries over",
    );
  });

  it("starts an Absence Type from Absence's settings", async () => {
    await policies.addType({ name: "Sick leave", family: "absence" });
    open();

    fireEvent.click(await cell("Sick leave"));
    const form = await dialog();
    expect(
      form.getByRole("checkbox", { name: "Needs approval in advance" }),
    ).not.toBeChecked();
    expect(
      form.getByRole("combobox", { name: "Backdating" }),
    ).toHaveTextContent("Allowed, with no limit");
    expect(form.getByRole("radio", { name: /^Doesn’t count/ })).toBeChecked();
    await save();

    expect(
      await (
        await grid()
      ).findByRole("button", {
        name: "Sick leave: Doesn’t count, no approval, backdated without limit",
      }),
    ).toBeInTheDocument();
  });

  it("backdates up to some days, and allows an Allowance of none", async () => {
    await policies.addType({ name: "Lieu time", family: "leave" });
    open();

    fireEvent.click(await cell("Lieu time"));
    const form = await dialog();
    await chooseOption(form, "Backdating", "Allowed up to some days");
    fireEvent.change(form.getByRole("spinbutton", { name: "Days back" }), {
      target: { value: "14" },
    });
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "0" },
    });
    await save();

    expect(
      await (
        await grid()
      ).findByRole("button", {
        name: "Lieu time: Counts, no Allowance, approval in advance, backdated up to 14 days, nothing carries over",
      }),
    ).toBeInTheDocument();
  });

  it("says what's wrong with an Allowance or days back, saving nothing", async () => {
    await policies.addType({ name: "Odd leave", family: "leave" });
    open();

    fireEvent.click(await cell("Odd leave"));
    const form = await dialog();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "2.25" },
    });
    await chooseOption(form, "Backdating", "Allowed up to some days");
    fireEvent.change(form.getByRole("spinbutton", { name: "Days back" }), {
      target: { value: "0" },
    });
    await save();

    expect(
      await form.findByText(
        "Give an Allowance in whole or half days, from 0 to 366",
      ),
    ).toBeVisible();
    expect(
      form.getByText("Give a whole number of days from 1 to 365"),
    ).toBeVisible();
    const { entries } = await policies.defaultPolicy();
    const type = (await policies.listTypes()).find(
      ({ name }) => name === "Odd leave",
    )!;
    expect(entries).not.toHaveProperty(type.id);
  });

  it("stops offering a Type the Default sets", async () => {
    const added = await policies.addType({
      name: "Ending leave",
      family: "leave",
    });
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      added.ok ? added.value.id : "",
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 5, carryOver: noCarryOver },
      },
      setUpDay,
    );
    open();

    fireEvent.click(await cell("Ending leave"));
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Stop offering" }),
    );

    expect(
      await (
        await grid()
      ).findByRole("button", { name: "Ending leave: Not offered" }),
    ).toBeInTheDocument();
  });
});

describe("a Type's carry-over rule", () => {
  it("is set in the Type's dialog while it counts, saying what it does", async () => {
    await policies.addType({ name: "Carried leave", family: "leave" });
    open();

    fireEvent.click(await cell("Carried leave"));
    const form = await dialog();
    const section = within(form.getByRole("group", { name: "Carry-over" }));
    expect(
      section.getByText(
        "A Worker with 7 days left when the Leave year ends loses them all. One who is 2 days over starts the next afresh.",
      ),
    ).toBeVisible();
    fireEvent.click(
      section.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.change(
      section.getByRole("spinbutton", { name: "Most days carried over" }),
      { target: { value: "5" } },
    );
    await chooseOption(section, "Carried days last", "For 3 months");
    fireEvent.click(
      section.getByRole("checkbox", { name: "A deficit carries over too" }),
    );
    expect(
      section.getByText(
        "A Worker with 7 days left when the Leave year ends takes 5 into the next, to use in its first 3 months; 2 days lapse. One who is 2 days over starts the next 2 days down.",
      ),
    ).toBeVisible();
    await save();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await cell("Carried leave")).toHaveTextContent(
      "Up to 5 days carry over, for 3 months · a deficit carries",
    );
  });

  it("isn't shown while the Type doesn't count", async () => {
    await policies.addType({ name: "Uncounted leave", family: "leave" });
    open();

    fireEvent.click(await cell("Uncounted leave"));
    const form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Doesn’t count/ }));

    expect(form.queryByRole("group", { name: "Carry-over" })).toBeNull();
  });

  it("takes a cap in whole and half days from half a day, saving nothing otherwise", async () => {
    await policies.addType({ name: "Overcapped leave", family: "leave" });
    open();

    fireEvent.click(await cell("Overcapped leave"));
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Most days carried over" }),
      { target: { value: "0" } },
    );
    await save();

    expect(
      await form.findByText(
        "Give the most days carried over in whole or half days, from 0.5 to 366",
      ),
    ).toBeVisible();
    const type = (await policies.listTypes()).find(
      ({ name }) => name === "Overcapped leave",
    )!;
    expect((await policies.defaultPolicy()).entries).not.toHaveProperty(
      type.id,
    );
  });

  it("notes a cap above the Allowance, and saves it", async () => {
    await policies.addType({ name: "Generous leave", family: "leave" });
    open();

    fireEvent.click(await cell("Generous leave"));
    const form = await dialog();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Most days carried over" }),
      { target: { value: "25.5" } },
    );

    expect(
      form.getByText(
        "More than the Allowance of 20 days: allowed, but is it meant?",
      ),
    ).toBeVisible();
    await save();
    expect(await cell("Generous leave")).toHaveTextContent(
      "Up to 25.5 days carry over",
    );
  });

  it("lasts for good, or 1 to 60 months, only when it carries; a deficit carries without one", async () => {
    await policies.addType({ name: "Deficit leave", family: "leave" });
    open();

    fireEvent.click(await cell("Deficit leave"));
    const form = await dialog();
    expect(
      form.queryByRole("combobox", { name: "Carried days last" }),
    ).toBeNull();
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    const expiry = form.getByRole("combobox", { name: "Carried days last" });
    fireEvent.click(expiry);
    fireEvent.keyDown(expiry, { key: "Enter" });
    const options = within(await screen.findByRole("listbox"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toEqual([
      "For good",
      "For 1 month",
      ...Array.from({ length: 59 }, (_, n) => `For ${n + 2} months`),
    ]);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    fireEvent.click(
      form.getByRole("checkbox", { name: "Unused days carry over" }),
    );
    fireEvent.click(
      form.getByRole("checkbox", { name: "A deficit carries over too" }),
    );
    await save();

    expect(await cell("Deficit leave")).toHaveTextContent(
      "Nothing carries over · a deficit carries",
    );
  });
});

describe("setting the Leave year", () => {
  it("sets its day and month", async () => {
    open();

    fireEvent.click(await cell("Leave year starts"));
    const form = await dialog();
    fireEvent.change(form.getByRole("spinbutton", { name: "Day" }), {
      target: { value: "6" },
    });
    await chooseOption(form, "Month", "April");
    expect(await form.findByRole("note")).toHaveTextContent(
      /^This moves the Leave years of \d+ Workers\. /,
    );
    await save();

    expect(
      await (
        await grid()
      ).findByRole("button", { name: "Leave year starts: 6 April" }),
    ).toBeInTheDocument();
    const { id } = await policies.defaultPolicy();
    await policies.setLeaveYear(id, { day: 1, month: 1 });
  });

  it("refuses a day past the 28th", async () => {
    open();

    fireEvent.click(await cell("Leave year starts"));
    const form = await dialog();
    fireEvent.change(form.getByRole("spinbutton", { name: "Day" }), {
      target: { value: "31" },
    });
    await save();

    expect(await form.findByText("Give a day from 1 to 28")).toBeVisible();
    expect((await policies.defaultPolicy()).leaveYear).toEqual({
      day: 1,
      month: 1,
    });
  });
});

describe("the Default's Holidays", () => {
  it("are Fixed while unset, and are set Floating, then unset again", async () => {
    const type = await policies.addType({
      name: "Default floated leave",
      family: "leave",
    });
    if (!type.ok) throw new Error("refused");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      type.value.id,
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
      },
      setUpDay,
    );
    open();

    expect(await cell("Holidays")).toHaveAccessibleName(
      "Holidays: Fixed, as no Policy sets them",
    );
    fireEvent.click(await cell("Holidays"));
    let form = await dialog();
    fireEvent.click(form.getByRole("radio", { name: /^Floating/ }));
    await chooseOption(form, "Type", "Default floated leave");
    await save();
    fireEvent.click(
      await (
        await grid()
      ).findByRole("button", {
        name: "Holidays: Floating into Default floated leave",
      }),
    );
    form = await dialog();
    fireEvent.click(form.getByRole("button", { name: "Unset, so Fixed" }));

    expect(
      await (
        await grid()
      ).findByRole("button", {
        name: "Holidays: Fixed, as no Policy sets them",
      }),
    ).toBeInTheDocument();
    expect((await policies.defaultPolicy()).holidays).toBeNull();
    await policies.clearPolicyType(id, type.value.id, setUpDay);
  });
});

describe("the Default's Timesheet", () => {
  it("ships as Off, and is set Optional, never left blank", async () => {
    open();

    expect(await cell("Timesheet")).toHaveAccessibleName("Timesheet: Off");
    fireEvent.click(await cell("Timesheet"));
    const form = await dialog();
    expect(form.queryByRole("button", { name: /^Use / })).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Optional/ }));
    await save();

    expect(
      await (
        await grid()
      ).findByRole("button", { name: "Timesheet: Optional" }),
    ).toBeInTheDocument();
    expect((await policies.defaultPolicy()).timesheet).toEqual({
      state: "optional",
    });
    await policies.setTimesheet((await policies.defaultPolicy()).id, {
      state: "off",
    });
  });
});

describe("renaming, Archiving and restoring a Type", () => {
  it("renames it from its row", async () => {
    await policies.addType({ name: "Moving house", family: "leave" });
    open();

    fireEvent.click(
      await (
        await grid()
      ).findByRole("button", { name: "Rename Moving house" }),
    );
    const form = await dialog();
    fireEvent.change(form.getByRole("textbox", { name: "Name" }), {
      target: { value: "House move" },
    });
    await save();

    expect(await cell("House move")).toBeInTheDocument();
  });

  it("hides an Archived Type until Show Archived Types, then restores it", async () => {
    await policies.addType({ name: "Retired leave", family: "leave" });
    open();

    fireEvent.click(
      await (
        await grid()
      ).findByRole("button", { name: "Archive Retired leave" }),
    );
    const asked = await dialog();
    expect(
      asked.getByRole("heading", { name: "Archive Retired leave?" }),
    ).toBeVisible();
    await press(asked, "Archive");
    expect(await findToast("status")).toHaveTextContent(
      "Archived Retired leave",
    );
    await waitFor(async () =>
      expect(
        (await grid()).queryByRole("button", { name: /^Retired leave: / }),
      ).toBeNull(),
    );

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Show Archived Types" }),
    );
    fireEvent.click(
      await (
        await grid()
      ).findByRole("button", { name: "Restore Retired leave" }),
    );

    expect(
      await (
        await grid()
      ).findByRole("button", { name: "Archive Retired leave" }),
    ).toBeInTheDocument();
  });
});

describe("the Workers under the Default Policy", () => {
  it("lists them a page at a time, counting them all", async () => {
    const all = await policies.workersUnder(await policies.defaultPolicy(), {
      size: 100,
    });
    expect(all.total).toBeGreaterThan(10);

    open();
    const list = await screen.findByRole("list", {
      name: "Workers under this Policy",
    });
    const names = (scope: HTMLElement) =>
      within(scope)
        .getAllByRole("link")
        .map((link) => link.textContent);
    expect(names(list)).toEqual(all.workers.slice(0, 10).map((w) => w.name));
    expect(
      screen.getByText(new RegExp(`^${all.total} Workers\\.`)),
    ).toBeVisible();

    const pages = screen.getByRole("navigation", { name: "Pages of Workers" });
    fireEvent.click(within(pages).getByRole("link", { name: "Next page" }));
    await waitFor(() =>
      expect(
        names(screen.getByRole("list", { name: "Workers under this Policy" })),
      ).toEqual(all.workers.slice(10, 20).map((w) => w.name)),
    );
  });
});
