import { newId } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { noCarryOver, type TypeSettings, unlimited } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { review, setHere, setupPage } from "../test/policy-setup";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day";

// Whose Balances change with when a Type's leave can be taken (ADR 0125), said
// before a Policy is saved.

const { db, policies, open, offered, addedPolicy } = await policyPages();

const label = "Can be taken";
// It asks once the fields have settled.
const waiting = { timeout: 5000 };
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
const ended = "Leave years that have ended stay as they are.";
const stops = "This Leave year’s leave stops being usable in it";
const starts = "This Leave year’s leave starts being usable in it";

const added = async (
  country: Country,
  name: string,
  leavingDate: string | null = null,
) => {
  const first = await db
    .selectFrom("workerCopies")
    .selectAll()
    .limit(1)
    .executeTakeFirstOrThrow();
  await db
    .insertInto("workerCopies")
    .values({
      ...first,
      id: newId(),
      name,
      country,
      region: null,
      accountId: null,
      startDate: "2015-01-01",
      serviceDate: null,
      leavingDate,
      archived: false,
    })
    .execute();
};
const opened = async (country: string, name: string) => {
  fireEvent.click(
    await (
      await grid(country)
    ).findByRole("button", { name: new RegExp(`^${name}: `) }),
  );
  return dialog();
};

beforeEach(async () => {
  await db.updateTable("workerCopies").set({ archived: true }).execute();
  return cleanup;
});

describe("whose Balances change with when leave can be taken, before it's saved", () => {
  it("says it when a Type is edited, keeps what was entered, and says nothing once it's as it was", async () => {
    const type = await offered("Semester", monthly);
    await added("SE", "Astrid Lind");
    await addedPolicy("SE");
    open("/policies/SE");
    const form = await opened("Sweden", "Semester");
    expect(form.queryByRole("note")).toBeNull();
    fireEvent.change(form.getByRole("spinbutton", { name: /^Allowance/ }), {
      target: { value: "25" },
    });

    await chooseOption(form, label, "From the next Leave year");
    const note = await form.findByRole(
      "note",
      { name: "If you save" },
      waiting,
    );
    expect(note).toHaveTextContent(
      `Semester: the Balance of Astrid Lind changes. ${stops}, and can be taken from the next.${ended}`,
    );

    await chooseOption(form, label, "As above (as it’s earned)");
    await waitFor(() => expect(form.queryByRole("note")).toBeNull(), waiting);
    await chooseOption(form, label, "From the next Leave year");
    expect(form.getByRole("spinbutton", { name: /^Allowance/ })).toHaveValue(
      25,
    );
    expect(
      await form.findByRole("note", { name: "If you save" }, waiting),
    ).toHaveTextContent(stops);
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      (
        await policies.policyAt({
          country: "SE",
          region: null,
          accountId: null,
        })
      )?.entries[type.id],
    ).toMatchObject({ counting: { allowance: 25, canBeTaken: "nextYear" } });
    cleanup();

    // And back again, by saving it or by handing it back.
    open("/policies/SE");
    const again = await opened("Sweden", "Semester");
    expect(
      await again.findByRole(
        "note",
        { name: "If you choose “Use Default”" },
        waiting,
      ),
    ).toHaveTextContent(starts);
    await chooseOption(again, label, "As it’s earned");
    expect(
      await again.findByRole(
        "note",
        { name: "If you save, or choose “Use Default”" },
        waiting,
      ),
    ).toHaveTextContent(starts);
  });

  it("says it with what it does to leavers in one warning, as Accrual is turned on with the choice made", async () => {
    const type = await offered("Ferie", monthly);
    await added("DK", "Freja Holm");
    await added("DK", "Left Already", "2020-06-30");
    const { id } = await addedPolicy("DK");
    const set = await policies.setPolicyType(
      id,
      type.id,
      {
        ...monthly,
        counting: {
          ...monthly.counting,
          accrual: "upfront",
          canBeTaken: "nextYear",
          wholeLastYearFrom: "first",
        },
      },
      setUpDay,
    );
    expect(set.ok).toBe(true);
    open("/policies/DK");
    const form = await opened("Denmark", "Ferie");
    await chooseOption(form, "Accrual", "Monthly");

    await waitFor(
      () =>
        expect(
          form.getByRole("note", { name: /^If you save/ }),
        ).toHaveTextContent(
          /1 Worker who has already left changes.*the Balance of Freja Holm changes/,
        ),
      waiting,
    );
  });

  it("says it of a Policy set up, with what it does to leavers in one warning, and nothing of nobody", async () => {
    await offered("Loma", monthly);
    await offered("Vuosiloma", {
      ...monthly,
      counting: { ...monthly.counting, accrual: "upfront" },
    });
    await added("FI", "Aino Koski");
    await added("FI", "Left Already", "2020-06-30");
    const name = "Once this Policy is added, Balances change";
    const setUp = async (country: string) => {
      open(`/policies/set-up/${country}`);
      const page = await setupPage();
      const setting = await setHere(page, "Loma");
      await chooseOption(setting, label, "From the next Leave year");
      return { page, setting };
    };

    const { page, setting } = await setUp("FI");
    expect(
      await setting.findByRole(
        "note",
        { name: "Once this Policy is added" },
        waiting,
      ),
    ).toHaveTextContent(`the Balance of Aino Koski changes. ${stops}`);
    const leavers = await setHere(page, "Vuosiloma");
    await chooseOption(
      leavers,
      "Give leavers the whole last Leave year",
      "From the first Leave year",
    );
    await review(page);
    const note = await page.findByRole("note", { name }, waiting);
    expect(note).toHaveTextContent(
      /The Entitlement to Vuosiloma of 1 Worker who has already left.*Loma: the Balance of Aino Koski changes/,
    );
    expect(page.getAllByRole("note", { name: /change$/ })).toHaveLength(1);
    expect(page.getByRole("button", { name: "Add Policy" })).toBeEnabled();
    cleanup();

    const nobody = (await setUp("RW")).page;
    await review(nobody);
    await waitFor(() =>
      expect(nobody.getByRole("button", { name: "Add Policy" })).toBeEnabled(),
    );
    expect(nobody.queryByRole("note", { name: /change/ })).toBeNull();
  });
});
