import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { noCarryOver, type TypeSettings } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { press } from "../test/press";

// Whether a Type scales up for more than full-time, set in a Policy's grid.

const { policies, open, offered, addedPolicy } = await policyPages();

const label = "Give more than the Allowance above full-time";
const scaled = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 20,
    carryOver: noCarryOver,
    scalesUp: true,
  },
} as const satisfies TypeSettings;

describe("scaling an Allowance up in a Policy", () => {
  const opened = async (country: string, name: string) => {
    fireEvent.click(
      await (
        await grid(country)
      ).findByRole("button", { name: new RegExp(`^${name}: `) }),
    );
    return dialog();
  };
  const entryAt = async (country: "DE" | "AT" | "CH", typeId: string) =>
    (await policies.policyAt({ country, region: null, accountId: null }))
      ?.entries[typeId] as TypeSettings;

  it("is off unless ticked, says what someone on six days gets, and is then said in the cell and in Changes", async () => {
    const type = await offered("Urlaub");
    await addedPolicy("DE");
    open("/policies/DE");
    const form = await opened("Germany", "Urlaub");
    const box = form.getByRole("checkbox", { name: label });
    expect(box).not.toBeChecked();
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "20" },
    });
    expect(
      form.getByText(
        /^Of 20 days, a Worker on 6 days a week gets 20 days.*: nobody gets more than the Allowance\.$/,
      ),
    ).toBeVisible();
    fireEvent.click(box);
    expect(
      form.getByText(/^Of 20 days, a Worker on 6 days a week gets 24 days/),
    ).toBeVisible();
    await press(form, "Save");

    const cell = await (
      await grid("Germany")
    ).findByRole("button", {
      name: /^Urlaub: 20 days a year.*more than the Allowance above full-time/i,
    });
    expect(cell).toHaveTextContent("More than the Allowance above full-time");
    expect(await entryAt("DE", type.id)).toMatchObject({
      counting: { proRate: true, scalesUp: true },
    });
    cleanup();

    open("/policies/DE?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      /more than the Allowance above full-time/i,
    );
    cleanup();
  });

  it("isn't said by a save that leaves it off, so such a Policy stays as it was", async () => {
    const type = await offered("Ferien");
    await addedPolicy("CH");
    open("/policies/CH");
    await press(await opened("Switzerland", "Ferien"), "Save");
    await (
      await grid("Switzerland")
    ).findByRole("button", { name: /^Ferien: 25 days a year/ });

    expect((await entryAt("CH", type.id)).counting).not.toHaveProperty(
      "scalesUp",
    );
    cleanup();
  });

  it("starts as the layer above has it, may be turned off, and is offered only where it's pro-rated", async () => {
    const type = await offered("Jahresurlaub", scaled);
    await addedPolicy("AT");
    open("/policies/AT");
    const form = await opened("Austria", "Jahresurlaub");
    const box = () => form.queryByRole("checkbox", { name: label });
    expect(box()).toBeChecked();

    const proRate = form.getByRole("checkbox", {
      name: "Pro-rate by Working pattern",
    });
    fireEvent.click(proRate);
    expect(box()).toBeNull();
    fireEvent.click(proRate);
    expect(box()).toBeChecked();
    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    expect(box()).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Days/ }));

    fireEvent.click(box()!);
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "20" },
    });
    await press(form, "Save");
    await (
      await grid("Austria")
    ).findByRole("button", {
      name: /^Jahresurlaub: .*never more than the allowance/i,
    });
    expect(await entryAt("AT", type.id)).toMatchObject({
      counting: { scalesUp: false },
    });
    cleanup();
  });

  it("is told of beside a Type counted per Rolling period", async () => {
    await offered("Erholung", scaled);
    await offered("Pflege");
    await addedPolicy("LU");
    open("/policies/LU");
    const form = await opened("Luxembourg", "Pflege");
    fireEvent.click(form.getByRole("radio", { name: /^Per Rolling period/ }));
    expect(
      form.getByText(
        /Per Leave year, only a Type set to scale up gives more than the Allowance\.$/,
      ),
    ).toBeVisible();
    cleanup();
  });
});
