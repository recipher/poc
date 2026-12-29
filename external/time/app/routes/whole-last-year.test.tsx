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

import { seededWorkers } from "../../db/seeded-workers.ts";
import { createTimeOffData } from "../data/time-off.server";
import { adoptable } from "../lib/country-templates/adopting";
import { templateAt } from "../lib/country-templates/index";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import { dialog, grid, perYear, policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { review, setHere, setupPage } from "../test/policy-setup";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day";

// From which Leave year a Type gives leavers the whole of their last, set in a
// Policy's grid and explained on a Balance.

const { db, data, alice, policies, entitlements, open, offered, addedPolicy } =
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

describe("whose Entitlements it changes, before it's saved", () => {
  // It asks once the fields have settled.
  const waiting = { timeout: 5000 };
  const added = async (country: "SE" | "FI" | "TH", leavingDate: string) => {
    const [first] = await db
      .selectFrom("workerCopies")
      .selectAll()
      .limit(1)
      .execute();
    const worker = {
      ...first!,
      id: newId(),
      country,
      region: null,
      accountId: null,
      startDate: "2015-01-01",
      serviceDate: null,
      leavingDate,
      archived: false,
    };
    await db.insertInto("workerCopies").values(worker).execute();
    return worker.id;
  };
  const adjusted = async (workerId: string, typeId: string, on: string) => {
    const made = await entitlements.addAdjustment(
      { workerId, typeId, days: 10, reason: "Law", leaveYear: "this" },
      on,
    );
    expect(made.ok).toBe(true);
  };

  it("says it of those who have left and those still to, when a Type is edited, and nothing once it's as it was", async () => {
    const type = await offered("Semesterlön", share);
    await db.updateTable("workerCopies").set({ leavingDate: null }).execute();
    const left = await added("SE", "2020-06-30");
    await added("SE", "2020-03-31");
    await added("SE", "2099-06-30");
    await adjusted(left, type.id, "2020-06-01");
    open("/policies/SE");
    fireEvent.click(
      await (
        await grid("Sweden")
      ).findByRole("button", { name: /^Semesterlön: / }),
    );
    const form = await dialog();
    expect(form.queryByRole("note")).toBeNull();

    await chooseOption(form, label, "From the first Leave year");

    const note = await form.findByRole(
      "note",
      { name: "If you save" },
      waiting,
    );
    expect(
      within(note)
        .getAllByText(/\.$/)
        .map(({ textContent }) => textContent),
    ).toEqual([
      "The Entitlement to Semesterlön of 2 Workers who have already left changes in their last Leave year. 1 of them has an Adjustment to it in that year.",
      "The Entitlement to Semesterlön of 1 Worker with a Leaving date still to come changes in their last Leave year. They have no Adjustment to it in that year.",
      "Adjustments stay as they are, so check that none already makes up the difference.",
    ]);
    expect(form.getByRole("button", { name: "Save" })).toBeEnabled();

    await chooseOption(form, label, "As above (off)");
    await waitFor(() => expect(form.queryByRole("note")).toBeNull());
    await chooseOption(form, label, "From the first Leave year");
    await press(form, "Save");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    cleanup();

    // Handing it back, or turning it off, takes it from them again.
    open("/policies/SE");
    fireEvent.click(
      await (
        await grid("Sweden")
      ).findByRole("button", { name: /^Semesterlön: / }),
    );
    const again = await dialog();
    expect(
      await again.findByRole(
        "note",
        { name: "If you choose “Use Default”" },
        waiting,
      ),
    ).toHaveTextContent(/2 Workers who have already left/);
    await chooseOption(again, label, "Off");
    expect(
      await again.findByRole(
        "note",
        { name: "If you save, or choose “Use Default”" },
        waiting,
      ),
    ).toHaveTextContent(/2 Workers who have already left/);
    cleanup();
  });

  it("says it when a Policy is set up, from a copy or by hand, and nothing where nobody leaves", async () => {
    // Sweden's gives it from the first Leave year, as saved above.
    await added("FI", "2020-06-30");
    const setUp = async (country: string) => {
      open(`/policies/set-up/${country}`);
      return setupPage();
    };
    const label = "Once this Policy is added, leavers’ Entitlements change";
    const copied = await setUp("FI");
    fireEvent.click(copied.getByRole("radio", { name: /^A copy/ }));
    await chooseOption(copied, "Policy to copy", "Sweden");
    await copied.findByText(/^Copies/);
    await review(copied);
    expect(
      await copied.findByRole("note", { name: label }, waiting),
    ).toHaveTextContent(
      /The Entitlement to Semesterlön of 1 Worker who has already left changes in their last Leave year\. They have no Adjustment to it in that year\./,
    );
    await waitFor(() =>
      expect(copied.getByRole("button", { name: "Add Policy" })).toBeEnabled(),
    );
    cleanup();

    const byHand = await setUp("FI");
    const setting = await setHere(byHand, "Semesterlön");
    await chooseOption(
      setting,
      "Give leavers the whole last Leave year",
      "From the first Leave year",
    );
    expect(
      await setting.findByRole(
        "note",
        { name: "Once this Policy is added" },
        waiting,
      ),
    ).toHaveTextContent(/1 Worker who has already left/);
    await review(byHand);
    expect(
      await byHand.findByRole("note", { name: label }, waiting),
    ).toBeVisible();
    cleanup();

    const nobody = await setUp("RW");
    fireEvent.click(nobody.getByRole("radio", { name: /^A copy/ }));
    await chooseOption(nobody, "Policy to copy", "Sweden");
    await nobody.findByText(/^Copies/);
    await review(nobody);
    await waitFor(() =>
      expect(nobody.getByRole("button", { name: "Add Policy" })).toBeEnabled(),
    );
    expect(nobody.queryByRole("note", { name: label })).toBeNull();
    cleanup();
  });

  it("says it when a Policy is set up from its Country's template", async () => {
    const type = await offered("Annual leave", share);
    const left = await added("TH", "2020-06-30");
    await adjusted(left, type.id, "2020-06-01");
    open("/policies/set-up/TH");
    const page = await setupPage();
    fireEvent.click(page.getByRole("radio", { name: /^Thailand’s template/ }));
    await review(page);

    expect(
      await page.findByRole(
        "note",
        { name: "Once this Policy is added, leavers’ Entitlements change" },
        waiting,
      ),
    ).toHaveTextContent(
      /The Entitlement to Annual leave of 1 Worker who has already left changes in their last Leave year\. They have an Adjustment to it in that year\./,
    );
    cleanup();
  });
});

describe("a Policy adopted from a template before it gave leavers the whole last Leave year", () => {
  it.each([
    {
      name: "Indonesia",
      at: { country: "ID", region: null, accountId: null },
      from: 1,
      page: "/policies/ID",
      noLonger: /No longer: .*Time still cuts it to a share/,
    },
    {
      name: "New York",
      at: { country: "US", region: "US-NY", accountId: null },
      from: 2,
      page: "/policies/US/regions/US-NY",
      noLonger: /No longer: .*Time cuts the year’s hours to a share/,
    },
  ] as const)(
    "stays as it was in $name, and says the newer one gives it",
    async ({ name, at, from, page, noLonger }) => {
      const { setup } = adoptable(
        templateAt(at.region ?? at.country, from)!,
        await policies.listTypes(),
        newId,
      );
      const adopted = await policies.addPolicyWith(at, setup, "2026-12-28");
      if (!adopted.ok) throw new Error(`${name} was refused`);
      open(page);

      const changed = within(
        await screen.findByRole("region", {
          name: `${name}’s template has a newer version`,
        }),
      );
      expect(
        changed.getByText(
          new RegExp(`adopted from version ${from}.*version ${from + 1}`),
        ),
      ).toBeInTheDocument();
      expect(
        changed.getByRole("row", {
          name: /^Last Leave year added Leavers get the whole last Leave year/,
        }),
      ).toBeInTheDocument();
      expect(
        changed.getByRole("list", { name: "What the Policy can’t hold" }),
      ).toHaveTextContent(noLonger);
      expect(await policies.policyAt(at)).toEqual(adopted.value);
      cleanup();
    },
  );
});
