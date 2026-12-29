import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import { createTimeOffData } from "../data/time-off.server";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import { dialog, grid, perYear, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day";

// From which Leave year a Type gives leavers the whole of their last, set in a
// Policy's grid and explained on a Balance.

const { db, data, alice, policies, open, offered, addedPolicy } =
  await policyPages();

const label = "Give leavers the whole last Leave year";
const whole = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 20,
    carryOver: noCarryOver,
    wholeLastYearFrom: "second",
  },
} as const satisfies TypeSettings;
const share = perYear(20);

describe("the whole last Leave year in a Policy", () => {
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

  it("is off unless a Leave year is chosen, and then said in the cell and in Changes", async () => {
    const type = await offered("Semester", share);
    await addedPolicy("SE");
    open("/policies/SE");
    const form = await opened("Sweden", "Semester");
    expect(form.getByRole("combobox", { name: label })).toHaveTextContent(
      "As above (off)",
    );
    expect(
      form.getByText(
        "Someone who leaves partway through a Leave year gets a share of the Allowance.",
      ),
    ).toBeVisible();

    await chooseOption(form, label, "From the second Leave year");
    expect(
      form.getByText(
        "Someone who leaves partway through a Leave year gets all 20 days, or a share if they leave before their second. The first is the one holding their Start date. Only the Leaving date stops cutting it down.",
      ),
    ).toBeVisible();
    await press(form, "Save");

    const cell = await (
      await grid("Sweden")
    ).findByRole("button", {
      name: /^Semester: 20 days a year.*leavers get the whole last leave year/i,
    });
    expect(cell).toHaveTextContent(
      "Leavers get the whole last Leave year from their second Leave year",
    );
    expect(await entryAt("SE", type.id)).toMatchObject({
      counting: { wholeLastYearFrom: "second" },
    });
    cleanup();

    open("/policies/SE?view=changes");
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      /leavers get the whole last leave year from their second leave year/i,
    );
    cleanup();
  });

  it("isn't said by a save that leaves it, so such a Policy stays as it was", async () => {
    const type = await offered("Ferie", share);
    await addedPolicy("DK");
    open("/policies/DK");
    await press(await opened("Denmark", "Ferie"), "Save");
    await (
      await grid("Denmark")
    ).findByRole("button", { name: /^Ferie: 20 days a year/ });
    expect((await entryAt("DK", type.id)).counting).not.toHaveProperty(
      "wholeLastYearFrom",
    );
    cleanup();

    open("/policies/default");
    const form = await opened("Default", "Ferie");
    expect(form.getByRole("combobox", { name: label })).toHaveTextContent(
      "Off",
    );
    await press(form, "Save");
    await (
      await grid("Default")
    ).findByRole("button", { name: /^Ferie: 20 days a year/ });
    const { entries } = await policies.defaultPolicy();
    expect((entries[type.id] as TypeSettings).counting).not.toHaveProperty(
      "wholeLastYearFrom",
    );
    cleanup();
  });

  it("starts as the layer above has it, may be turned off, and isn't offered with monthly Accrual", async () => {
    const type = await offered("Feriedager", whole);
    await addedPolicy("NO");
    open("/policies/NO");
    const form = await opened("Norway", "Feriedager");
    expect(form.getByRole("combobox", { name: label })).toHaveTextContent(
      "As above (from the second Leave year)",
    );

    await chooseOption(form, "Accrual", "Monthly");
    expect(form.queryByRole("combobox", { name: label })).toBeNull();
    await chooseOption(form, "Accrual", "Upfront");
    await chooseOption(form, label, "Off");
    await press(form, "Save");

    const cell = await (
      await grid("Norway")
    ).findByRole("button", {
      name: /^Feriedager: .*leavers get a share of the last Leave year/,
    });
    expect(cell).toHaveTextContent(
      "Leavers get a share of the last Leave year",
    );
    expect(await entryAt("NO", type.id)).toMatchObject({
      counting: { accrual: "upfront", wholeLastYearFrom: "off" },
    });
    cleanup();
  });

  it("goes unsaid in the cell where a Policy turns it off and nothing above it had it on", async () => {
    const type = await offered("Orlof", share);
    const { id } = await addedPolicy("IS");
    await policies.setPolicyType(
      id,
      type.id,
      { ...share, counting: { ...whole.counting, wholeLastYearFrom: "off" } },
      setUpDay,
    );
    open("/policies/IS");
    expect(
      await (
        await grid("Iceland")
      ).findByRole("button", { name: /^Orlof: 20 days a year/ }),
    ).not.toHaveTextContent(/leavers/i);
    cleanup();
  });
});

describe("the whole last Leave year on a Balance", () => {
  it("tells the Worker and their Approver why the year isn't cut down", async () => {
    await offered("Leavers’ leave", whole);
    const oliver = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
    // Two Leave years on, whichever day of the year they started.
    const year = Number(oliver.startDate.slice(0, 4)) + 2;
    await db
      .updateTable("workerCopies")
      .set({ leavingDate: `${year}-06-30` })
      .where("id", "=", oliver.id)
      .execute();
    for (const [path, grants] of [
      [`/my-time-off/${year}`, ["can_view", "owner"]],
      [
        `/team/${oliver.id}/${year}`,
        ["can_view", "account_approver", "can_manage_time", "can_decide_time"],
      ],
    ] as const) {
      renderAt(path, data, {
        email: oliver.email,
        grants: { [`worker:${oliver.id}`]: grants } as unknown as Grants,
        policies,
        timeOff: createTimeOffData(db, alice, memoryPublisher()),
        today: `${year}-06-15`,
      });

      const card = await screen
        .findByRole("region", { name: "Balances" })
        .then((balances) =>
          within(balances).getByText("Leavers’ leave").closest("li")!,
        );
      expect(card).toHaveTextContent("20 days left");
      fireEvent.click(within(card).getAllByRole("button")[0]!);
      expect(
        (
          await screen.findAllByText(
            /gives leavers the whole last Leave year, so the Leaving date, 30 Jun .* doesn’t cut it down/,
          )
        )[0],
      ).toBeVisible();
      cleanup();
    }
  });
});
