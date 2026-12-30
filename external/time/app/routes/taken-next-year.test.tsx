import { newId } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import { createTimeOffData } from "../data/time-off.server";
import { noCarryOver, type TypeSettings, unlimited } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";

// Leave earned in one Leave year and taken in the next (ADR 0125), chosen in a
// Policy's grid and explained on a Balance.

const { db, data, alice, policies, open, offered, addedPolicy } =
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

    const id = newId();
    const dates = [5, 6, 7, 8, 9].map((day) => `${year}-07-0${day}`);
    await db
      .insertInto("timeOff")
      .values({
        id,
        workerId: oliver.id,
        typeId: type.id,
        state: "approved",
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
    const card = await cardAt(own);
    expect(card).toHaveTextContent("5 days of it used early");
    expect(card).toHaveTextContent("5 days over");
    expect(card).not.toHaveTextContent(/none yet/i);
    cleanup();
  });
});
