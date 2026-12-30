import { newId } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import { createTimeOffData } from "../data/time-off.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { insertYearlyAddition } from "../data/yearly-additions.server";
import { noCarryOver, type TypeSettings, unlimited } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";

// Leave earned in one Leave year and taken in the next (ADR 0125), chosen in a
// Policy's grid and explained on a Balance.

const { db, data, alice, policies, entitlements, open, offered, addedPolicy } =
  await policyPages();

const label = "Can be taken";
const monthly = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 20,
    accrual: "monthly",
    carryOver: {
      ...noCarryOver,
      tiers: [{ cap: unlimited, expiryMonths: 12 }],
    },
  },
} as const satisfies TypeSettings;
const nextYear = {
  ...monthly,
  counting: { ...monthly.counting, canBeTaken: "nextYear" },
} as const satisfies TypeSettings;

describe("when earned leave can be taken, in a Policy", () => {
  const opened = async (country: string, name: string) => {
    fireEvent.click(
      await (
        await grid(country)
      ).findByRole("button", { name: new RegExp(`^${name}: `) }),
    );
    return dialog();
  };
  const entryAt = async (country: "SE" | "NO" | "DK", typeId: string) =>
    (await policies.policyAt({ country, region: null, accountId: null }))
      ?.entries[typeId] as TypeSettings;

  it("is offered only while it's earned monthly, and then said in the cell and in Changes", async () => {
    const type = await offered("Semester", monthly);
    await addedPolicy("SE");
    open("/policies/SE");
    const form = await opened("Sweden", "Semester");
    expect(form.getByRole("combobox", { name: label })).toHaveTextContent(
      "As above (as it’s earned)",
    );
    await chooseOption(form, "Accrual", "Upfront");
    expect(form.queryByRole("combobox", { name: label })).toBeNull();
    await chooseOption(form, "Accrual", "Monthly");
    await chooseOption(form, label, "From the next Leave year");
    await press(form, "Save");

    expect(
      await (
        await grid("Sweden")
      ).findByRole("button", {
        name: /^Semester: 20 days a year.*can be taken from the next leave year/i,
      }),
    ).toHaveTextContent("Can be taken from the next Leave year");
    expect(await entryAt("SE", type.id)).toMatchObject({
      counting: { canBeTaken: "nextYear" },
    });
    cleanup();

    open("/policies/SE?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(/can be taken from the next leave year/i);
    cleanup();
  });

  it("isn't said by a save that leaves it, so such a Policy stays as it was", async () => {
    const type = await offered("Ferie", monthly);
    await addedPolicy("DK");
    open("/policies/DK");
    await press(await opened("Denmark", "Ferie"), "Save");
    await (
      await grid("Denmark")
    ).findByRole("button", { name: /^Ferie: 20 days a year/ });
    expect((await entryAt("DK", type.id)).counting).not.toHaveProperty(
      "canBeTaken",
    );
    cleanup();

    open("/policies/default");
    const form = await opened("Default", "Ferie");
    expect(form.getByRole("combobox", { name: label })).toHaveTextContent(
      "As it’s earned",
    );
    await press(form, "Save");
    await (
      await grid("Default")
    ).findByRole("button", { name: /^Ferie: 20 days a year/ });
    expect(
      ((await policies.defaultPolicy()).entries[type.id] as TypeSettings)
        .counting,
    ).not.toHaveProperty("canBeTaken");
    cleanup();
  });

  it("is refused, with why, where the Carry-over would lose some", async () => {
    const type = await offered("Feriedager", {
      ...monthly,
      counting: { ...monthly.counting, carryOver: noCarryOver },
    });
    await addedPolicy("NO");
    open("/policies/NO");
    const form = await opened("Norway", "Feriedager");
    await chooseOption(form, label, "From the next Leave year");
    await press(form, "Save");
    expect(
      await form.findByText(
        /needs a Carry-over with no limit, lasting at least 12 months or for good/,
      ),
    ).toBeVisible();
    expect(await entryAt("NO", type.id)).toBeUndefined();
    cleanup();
  });
});

describe("leave taken from the next Leave year, on a Balance", () => {
  it("gives the Worker and their Approver none to take, and what's earned on a line of its own", async () => {
    const type = await offered("Next-year leave", nextYear);
    const oliver = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
    const year = Number(oliver.startDate.slice(0, 4)) + 2;
    const cardAt = async ([path, grants]: readonly [
      string,
      readonly string[],
    ]) => {
      renderAt(path, data, {
        email: oliver.email,
        grants: { [`worker:${oliver.id}`]: grants } as unknown as Grants,
        policies,
        timeOff: createTimeOffData(db, alice, memoryPublisher()),
        today: `${year}-07-15`,
      });
      return screen
        .findByRole("region", { name: "Balances" })
        .then((balances) =>
          within(balances).getByText("Next-year leave").closest("li")!,
        );
    };
    const own = [`/my-time-off/${year}`, ["can_view", "owner"]] as const;
    const team = [
      `/team/${oliver.id}/${year}`,
      ["can_view", "account_approver", "can_manage_time", "can_decide_time"],
    ] as const;
    const line = new RegExp(
      `Earned for the Leave year from 1 Jan ${year + 1}: 10 days so far, of 20 · 1.67 more on 31 Jul`,
    );
    for (const at of [own, team]) {
      const card = await cardAt(at);
      expect(card).toHaveTextContent(line);
      expect(card).not.toHaveTextContent(/20 days left|10 days left/);
      cleanup();
    }

    const adds = async (state: "approved" | "requested", dates: string[]) => {
      const id = newId();
      await db
        .insertInto("timeOff")
        .values({
          id,
          workerId: oliver.id,
          typeId: type.id,
          state,
          firstDay: dates[0]!,
          lastDay: dates.at(-1)!,
          createdBy: alice,
          updatedBy: alice,
        })
        .execute();
      await db
        .insertInto("timeOffDays")
        .values(
          dates.map((date) => ({
            timeOffId: id,
            date,
            amount: "1",
            minutes: 480,
          })),
        )
        .execute();
    };
    await adds(
      "approved",
      [5, 6, 7, 8, 9].map((day) => `${year}-07-0${day}`),
    );
    const card = await cardAt(own);
    expect(card).toHaveTextContent("5 days of it used early");
    expect(card).toHaveTextContent("5 days over");
    expect(card).not.toHaveTextContent(/none yet/i);
    cleanup();

    // The next Leave year has the rest, expected, to them and their Approver.
    const later = ([path, grants]: typeof own | typeof team, by: number) =>
      cardAt([path.replace(/\d+$/, String(year + by)), grants]);
    for (const at of [own, team]) {
      const next = await later(at, 1);
      expect(next).toHaveTextContent("15 days left of 15 days, expected");
      expect(next).toHaveTextContent(
        `Expected to be carried from ${year} use by 31 Dec15 of 15 left`,
      );
      expect(next).not.toHaveTextContent("Only an Administrator can extend");
      cleanup();

      const far = await later(at, 2);
      expect(far).toHaveTextContent(`Not known yet until 1 Jan ${year + 1}`);
      expect(far).not.toHaveTextContent(/days left|expected/);
      cleanup();
    }

    // Asked for in either, their Approver isn't warned of a figure that's wrong.
    await adds("requested", [`${year + 1}-05-04`, `${year + 1}-05-05`]);
    await adds("requested", [`${year + 2}-05-07`]);
    await cardAt(team);
    const asking = async (name: RegExp) =>
      (await screen.findAllByRole("group", { name })).map(
        (group) => group.textContent,
      );
    expect(await asking(/^Within what they have$/)).toEqual([
      expect.stringContaining("Left, as expected: 15 days → 13 days"),
    ]);
    expect(await asking(/^Not known yet$/)).toEqual([
      expect.stringContaining(`isn’t known until 1 Jan ${year + 1}`),
    ]);
    cleanup();
  });
});

describe("what a change does to leave earned for the next Leave year, before it's saved", () => {
  const today = "2026-07-15";
  const marcus = seededWorkers.find(({ name }) => name === "Marcus Johnson")!;

  const patternPreviewed = async () => {
    renderAt(`/team/${marcus.id}/working-pattern`, data, {
      email: alice.email,
      grants: {
        [`worker:${marcus.id}`]: [
          "can_view",
          "account_approver",
          "can_manage_time",
          "can_decide_time",
        ],
      } as unknown as Grants,
      policies,
      timeOff: createTimeOffData(db, alice, memoryPublisher()),
      workingPatterns: createWorkingPatternsData(db, alice, memoryPublisher()),
      today,
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Working pattern" }),
    );
    const form = await dialog();
    fireEvent.change(form.getByLabelText("Week 1, Fri"), {
      target: { value: "" },
    });
    fireEvent.click(form.getByRole("button", { name: "See what it does" }));
    return form;
  };

  it("is said as that by a Working pattern's preview", async () => {
    await offered("Pattern leave", nextYear);
    const form = await patternPreviewed();

    // 200 days at 5 days a week and 165 at 4: 20 × 200/365 + 16 × 165/365
    // is 18.19, up to 18.5.
    expect(
      await form.findByRole("row", {
        name: /Pattern leave ?1 Jan 2026 – 31 Dec 2026/,
      }),
    ).toHaveTextContent("20 days → 18.5 days for the next Leave year");
    cleanup();
  });

  it("isn't said to go below nothing in a Leave year not known yet, by a Working pattern's preview", async () => {
    const type = await offered("Far leave", nextYear);
    const booked = await createTimeOffData(
      db,
      alice,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: marcus.id,
        typeId: type.id,
        firstDay: "2028-01-10",
        lastDay: "2028-01-14",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
      { recording: { roles: asWorkforceManager } },
    );
    if (!booked.ok) throw new Error(`Refused: ${JSON.stringify(booked)}`);
    const form = await patternPreviewed();

    const far = await form.findByRole("row", {
      name: /Far leave ?1 Jan 2028 – 31 Dec 2028, what carries into it not known yet/,
    });
    expect(far).toHaveTextContent("−5 days → −4 days");
    expect(within(far).getAllByRole("cell").at(-1)).not.toHaveClass(
      "text-destructive",
    );
    expect(form.queryByText(/goes below nothing/)).toBeNull();
    cleanup();
  });

  it("is said as that by a changed Yearly addition's preview", async () => {
    const type = await offered("Addition leave", nextYear);
    await db.transaction().execute((trx) =>
      insertYearlyAddition(
        trx,
        {
          workerId: marcus.id,
          typeId: type.id,
          country: marcus.country,
          days: 5,
          firstYearStart: "2024-01-01",
          lastYearStart: null,
          reason: "Extra days by law",
        },
        alice,
      ),
    );
    renderAt(`/entitlements?q=${encodeURIComponent(marcus.name)}`, data, {
      email: alice.email,
      policies,
      entitlements,
      today,
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Change Marcus Johnson’s Yearly addition to Addition leave",
      }),
    );
    const form = await dialog();
    fireEvent.change(
      form.getByRole("spinbutton", { name: "Days a Leave year" }),
      { target: { value: "2" } },
    );
    await waitFor(() =>
      expect(form.getByRole("list", { name: "Entitlement" })).toHaveTextContent(
        "25 days → 22 days",
      ),
    );
    expect(
      form.getByText(/^Addition leave earned for the next Leave year with/),
    ).toBeVisible();
    cleanup();
  });
});
