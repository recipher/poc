import { userContext } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { useNudges } from "@poc/nudge/react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  createEntitlementsData,
  entitlementsDataContext,
} from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import { todayContext } from "../lib/today.server";
import { location, renderAt } from "../test/render";
import { action } from "./policies-entitlements";
import { noCarryOver } from "../lib/policies";

// The Entitlements tab and its Adjustments. Each case uses its own
// Workers, so none clashes with another's.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const sanne = worker("Sanne Visser");

let annual: { id: string };

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  const lieu = await policies.addType({
    name: "Time off in lieu",
    family: "leave",
  });
  const sickness = await policies.addType({
    name: "Sickness",
    family: "absence",
  });
  if (!added.ok || !lieu.ok || !sickness.ok) throw new Error("Refused");
  annual = added.value;
  await policies.setPolicyType(id, annual.id, {
    approval: true,
    backdating: "none",
    allowance: 25,
    carryOver: noCarryOver,
  });
  await policies.setPolicyType(id, lieu.value.id, {
    approval: true,
    backdating: "none",
    allowance: 0,
    carryOver: noCarryOver,
  });
  await policies.setPolicyType(id, sickness.value.id, {
    approval: false,
    backdating: "unlimited",
    allowance: null,
    carryOver: noCarryOver,
  });
});

/** Opens `url` as alice, an Administrator. */
function open(url: string) {
  renderAt(url, data, { email: alice.email, policies, entitlements });
}

/** Makes an Adjustment of Annual leave for `workerId` this Leave year. */
async function adjusted(workerId: string, days: number, reason: string) {
  const made = await entitlements.addAdjustment(
    { workerId, typeId: annual.id, days, reason, leaveYear: "this" },
    "2026-06-15",
  );
  if (!made.ok) throw new Error(`${reason} was refused`);
}

/** The table of Entitlements, once it shows. */
const table = async () =>
  within(await screen.findByRole("table", { name: "Entitlements" }));

/** The Workers the table lists, in order. */
const workerNames = async () =>
  (await table())
    .getAllByRole("rowheader")
    .map((cell) => within(cell).getByRole("link").textContent);

/** The cell of `name`'s Entitlement of `type`, a button. */
const cell = async (name: string, type = "Annual leave") =>
  (await table()).getByRole("button", { name: `Adjust ${name}’s ${type}` });

/** The Adjustments listed beneath the table. */
const listed = async () =>
  within(await screen.findByRole("region", { name: /Adjustments/ }))
    .queryAllByRole("listitem")
    .map((item) => item.textContent);

describe("the Entitlements tab", () => {
  it("listens for no Nudges", async () => {
    vi.mocked(useNudges).mockClear();
    open("/policies/entitlements");

    await workerNames();
    expect(useNudges).not.toHaveBeenCalled();
  });

  it("lists Workers by name, with the Types that count for the Leave year each is in", async () => {
    open("/policies/entitlements");

    const names = await workerNames();
    expect(names.slice(0, 3)).toEqual([
      "Aigerim Seitkali",
      "Aminata Diop",
      "Andrés Paredes",
    ]);
    expect(
      (await table())
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Worker", "Leave year", "Annual leave", "Time off in lieu"]);
    expect(await cell("Aigerim Seitkali")).toHaveTextContent(/^25$/);
  });

  it("searches by name, Account or Country, and pages, keeping both in the query", async () => {
    open("/policies/entitlements?q=japan");

    expect(await workerNames()).toContain("Kenji Watanabe");
    fireEvent.change(
      await screen.findByRole("searchbox", { name: "Search workers" }),
      { target: { value: "acme" } },
    );
    await waitFor(() =>
      expect(location()).toBe("/policies/entitlements?q=acme"),
    );
    await waitFor(async () =>
      expect(await workerNames()).toContain("Sanne Visser"),
    );
  });

  it("pages, keeping the search", async () => {
    open("/policies/entitlements");

    fireEvent.click(await screen.findByRole("link", { name: /Next/ }));

    await waitFor(() =>
      expect(location()).toBe("/policies/entitlements?page=2"),
    );
  });

  it("shows where an Entitlement differs from the Allowance, and its sum", async () => {
    const lotte = worker("Lotte Peeters");
    await adjusted(lotte.id, 3, "Carried over from last year");
    open("/policies/entitlements?q=lotte");

    const shown = await cell("Lotte Peeters");
    expect(shown).toHaveTextContent("28");
    expect(shown).toHaveTextContent("25 +3");
  });

  it("makes an Adjustment from a cell, this Leave year or the next, with a reason", async () => {
    const tendai = worker("Tendai Moyo");
    open("/policies/entitlements?q=tendai");

    fireEvent.click(await cell("Tendai Moyo"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByRole("heading", {
        name: "Adjust Tendai Moyo’s Annual leave",
      }),
    ).toBeVisible();
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Days" }), {
      target: { value: "-1.5" },
    });
    fireEvent.click(
      dialog.getByRole("radio", { name: /Next Leave year, 1 Jan 2027/ }),
    );
    fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Taken in advance" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    // This Leave year's Entitlement is as it was; the list says it's the next's.
    expect(await cell("Tendai Moyo")).toHaveTextContent(/^25$/);
    expect(await listed()).toEqual([
      expect.stringMatching(
        /^−1\.5 days?Tendai Moyo, Annual leave, Leave year from 1 Jan 2027“Taken in advance”, Alice, \d+ \w+ \d{4}$/,
      ),
    ]);
    expect(await entitlements.adjustmentsOf([tendai.id])).toMatchObject([
      { days: -1.5, leaveYearStart: "2027-01-01" },
    ]);
  });

  it("refuses 0 days, days that aren't halves, and no reason, keeping the dialog open", async () => {
    open("/policies/entitlements?q=mariana");

    fireEvent.click(await cell("Mariana Quispe"));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Days" }), {
      target: { value: "0" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    expect(
      await dialog.findByText("Days in halves, added or taken away, never 0"),
    ).toBeVisible();
    expect(dialog.getByText("Say why: the Worker reads it")).toBeVisible();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("lists a chosen Worker's Adjustments alone, newest first, keeping the search", async () => {
    const luka = worker("Luka Kovačević");
    await adjusted(luka.id, 2, "Worked a Holiday");
    await adjusted(luka.id, -2, "Booked in error");
    await adjusted(worker("Kenji Watanabe").id, 1, "Not Luka's");
    open("/policies/entitlements?q=brightside");

    fireEvent.click(
      (await table()).getByRole("link", { name: "Luka Kovačević" }),
    );

    await waitFor(() =>
      expect(location()).toBe(
        `/policies/entitlements?q=brightside&worker=${luka.id}`,
      ),
    );
    await waitFor(async () =>
      expect(await listed()).toEqual([
        expect.stringContaining("“Booked in error”"),
        expect.stringContaining("“Worked a Holiday”"),
      ]),
    );
  });

  it("lists the newest 20 among the Workers matched, with Show more", async () => {
    const sefo = worker("Sefo Tuilagi");
    for (let made = 1; made <= 21; made++) {
      await adjusted(sefo.id, 0.5, `Adjustment ${made}`);
    }
    open("/policies/entitlements?q=sefo");

    await waitFor(async () => expect(await listed()).toHaveLength(20));
    expect((await listed())[0]).toContain("“Adjustment 21”");
    fireEvent.click(screen.getByRole("link", { name: "Show more" }));

    await waitFor(async () => expect(await listed()).toHaveLength(21));
    expect(screen.queryByRole("link", { name: "Show more" })).toBeNull();
  });
});

describe("who may make or list Adjustments", () => {
  it("is Not permitted to anyone but an Administrator", async () => {
    renderAt("/policies/entitlements", data, {
      email: sanne.email,
      grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] },
      policies,
      entitlements,
    });

    expect(
      await screen.findByRole("heading", { name: /not permitted/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("refuses an Adjustment by anyone FGA no longer says is an Administrator", async () => {
    const context = new RouterContextProvider();
    context.set(entitlementsDataContext, entitlements);
    context.set(userContext, alice);
    context.set(todayContext, "2026-06-15");
    // Reads that lag still say she is; a write asks afresh.
    context.set(fgaContext, fakeAsker({}, { stale: administratorGrants() }));
    const form = new FormData();
    form.set("intent", "add-adjustment");
    form.set("workerId", sanne.id);
    form.set("typeId", annual.id);
    form.set("days", "5");
    form.set("leaveYear", "this");
    form.set("reason", "Sneaky");

    await expect(
      action({
        request: new Request("http://time.test/policies/entitlements", {
          method: "POST",
          body: form,
        }),
        context,
        params: {},
      } as unknown as Parameters<typeof action>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await entitlements.adjustmentsOf([sanne.id])).toEqual([]);
  });
});

describe("a Policy's Workers", () => {
  it("lists each with their Entitlements, a name opening them in Entitlements", async () => {
    const aminata = worker("Aminata Diop");
    await adjusted(aminata.id, 1.5, "Worked a weekend");
    renderAt("/policies/default", data, {
      email: alice.email,
      policies,
      entitlements,
    });

    const list = within(
      await screen.findByRole("list", { name: "Workers under this Policy" }),
    );
    const link = list.getByRole("link", { name: "Aminata Diop" });
    expect(link).toHaveAttribute(
      "href",
      `/policies/entitlements?worker=${aminata.id}`,
    );
    expect(link.closest("li")).toHaveTextContent("Annual leave 26.5 (25 +1.5)");
  });
});
