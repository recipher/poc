import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import { createTimeOffData } from "../data/time-off.server";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";

// Whether a Type gives joiners the whole first Leave year, set in a Policy's
// grid and explained on a Balance.

const { db, data, alice, policies, open, offered, addedPolicy } =
  await policyPages();

const label = "Give joiners in their first Leave year";
const whole = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: noCarryOver,
    wholeFirstYear: true,
  },
} as const satisfies TypeSettings;

describe("the whole first Leave year in a Policy", () => {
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

  it("is off unless chosen, and then said in the cell and in Changes", async () => {
    const type = await offered("Semester");
    await addedPolicy("SE");
    open("/policies/SE");
    const form = await opened("Sweden", "Semester");
    expect(form.getByRole("combobox", { name: label })).toHaveTextContent(
      "A share of it",
    );
    expect(
      form.getByText(
        "Someone who starts partway through a Leave year gets a share of the Allowance.",
      ),
    ).toBeVisible();

    await chooseOption(form, label, "The whole of it");
    expect(
      form.getByText(
        "Someone who starts partway through a Leave year gets all 25 days. Only the Start date stops cutting it down: a Leaving date, a Waiting period that earns nothing and pro-rating still do.",
      ),
    ).toBeVisible();
    await press(form, "Save");

    const cell = await (
      await grid("Sweden")
    ).findByRole("button", {
      name: /^Semester: 25 days a year.*joiners get the whole first leave year/i,
    });
    expect(cell).toHaveTextContent("Joiners get the whole first Leave year");
    expect(await entryAt("SE", type.id)).toMatchObject({
      counting: { wholeFirstYear: true },
    });
    cleanup();

    open("/policies/SE?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(/joiners get the whole first leave year/i);
    cleanup();
  });

  it("isn't said by a save that leaves it off, so such a Policy stays as it was", async () => {
    const type = await offered("Ferie");
    await addedPolicy("DK");
    open("/policies/DK");
    const form = await opened("Denmark", "Ferie");
    await press(form, "Save");
    await (
      await grid("Denmark")
    ).findByRole("button", { name: /^Ferie: 25 days a year/ });

    expect((await entryAt("DK", type.id)).counting).not.toHaveProperty(
      "wholeFirstYear",
    );
    cleanup();
  });

  it("starts as the layer above has it, may be turned off, and isn't offered with monthly Accrual", async () => {
    const type = await offered("Feriedager", whole);
    await addedPolicy("NO");
    open("/policies/NO");
    const form = await opened("Norway", "Feriedager");
    expect(form.getByRole("combobox", { name: label })).toHaveTextContent(
      "The whole of it",
    );

    await chooseOption(form, "Accrual", "Monthly");
    expect(form.queryByRole("combobox", { name: label })).toBeNull();
    await chooseOption(form, "Accrual", "Upfront");
    await chooseOption(form, label, "A share of it");
    await press(form, "Save");

    const cell = await (
      await grid("Norway")
    ).findByRole("button", {
      name: /^Feriedager: .*joiners get a share of the first Leave year/,
    });
    expect(cell).not.toHaveTextContent(/joiners/i);
    expect(await entryAt("NO", type.id)).toMatchObject({
      counting: { accrual: "upfront", wholeFirstYear: false },
    });
    cleanup();
  });
});

describe("an amount for each full month in a Policy", () => {
  it("is chosen with its amount and its most, said in the cell and in Changes, and kept when opened again", async () => {
    const type = await offered("Férias");
    await addedPolicy("PT");
    open("/policies/PT");
    const opening = async () => {
      fireEvent.click(
        await (
          await grid("Portugal")
        ).findByRole("button", { name: /^Férias: / }),
      );
      return dialog();
    };
    const form = await opening();
    await chooseOption(form, label, "An amount for each full month");
    fireEvent.change(form.getByLabelText("For each full month"), {
      target: { value: "2" },
    });
    fireEvent.change(form.getByLabelText("Up to"), { target: { value: "1" } });
    await press(form, "Save");
    expect(
      await form.findByText("Give at least the amount for one month"),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Up to"), { target: { value: "20" } });
    expect(
      form.getByText(/With 6 full months left in it, someone gets 12 days/),
    ).toBeVisible();
    await press(form, "Save");

    const says =
      /joiners get 2 days for each full month of the first leave year, up to 20 days/i;
    await (
      await grid("Portugal")
    ).findByRole("button", {
      name: /^Férias: .*joiners get 2 days for each full month of the first Leave year, up to 20 days/i,
    });
    const { entries } = (await policies.policyAt({
      country: "PT",
      region: null,
      accountId: null,
    }))!;
    expect(entries[type.id]).toMatchObject({
      counting: {
        wholeFirstYear: false,
        firstYearByMonth: { amount: 2, most: 20 },
      },
    });
    const again = await opening();
    expect(again.getByLabelText("For each full month")).toHaveValue(2);
    expect(again.getByLabelText("Up to")).toHaveValue(20);
    cleanup();

    open("/policies/PT?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(says);
    cleanup();
  });
});

describe("the whole first Leave year on a Balance", () => {
  it("says why the year isn't cut down", async () => {
    await offered("Joiners’ leave", whole);
    const oliver = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
    const year = oliver.startDate.slice(0, 4);
    renderAt(`/my-time-off/${year}`, data, {
      email: oliver.email,
      grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
      policies,
      timeOff: createTimeOffData(db, alice, memoryPublisher()),
      today: oliver.startDate,
    });

    const card = await screen
      .findByRole("region", { name: "Balances" })
      .then((balances) =>
        within(balances).getByText("Joiners’ leave").closest("li")!,
      );
    expect(card).toHaveTextContent("25 days left");
    fireEvent.click(within(card).getAllByRole("button")[0]!);
    expect(
      (
        await screen.findAllByText(
          /gives joiners the whole first Leave year, so the Start date, .* doesn’t cut it down/,
        )
      )[0],
    ).toBeVisible();
    cleanup();
  });
});
