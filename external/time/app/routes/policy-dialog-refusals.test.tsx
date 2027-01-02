import { fireEvent, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TypeSettings } from "../lib/policies";
import { dialog, grid, perYear, policyPages } from "../test/policy-page";
import { type } from "../test/policy-setup";
import { press } from "../test/press";

// What only the server refuses, in a Policy's dialogs: each error beside what
// it's about, and what was typed kept. Each case uses its own Country and Type.

const { policies, open, offered, addedPolicy } = await policyPages();

afterEach(() => void vi.restoreAllMocks());

const openCell = async (policy: string, name: RegExp) => {
  fireEvent.click(await (await grid(policy)).findByRole("button", { name }));
  return dialog();
};

/**
 * Has the server refuse a part of a Type's settings with `errors`, once the
 * function it gives is called.
 */
function refusing(errors: Record<string, string>) {
  type Put = Awaited<ReturnType<typeof policies.setPolicyTypePart>>;
  let answer: (put: Put) => void;
  const promise = new Promise<Put>((resolve) => (answer = resolve));
  vi.spyOn(policies, "setPolicyTypePart").mockReturnValue(promise);
  return () => answer({ ok: false, failure: "invalid", errors });
}

const anAmount = { allowance: 3, deadline: null, mostBlocks: null };
const perOccasion = (
  gives: Extract<TypeSettings["counting"], { per: "occasion" }>["gives"],
): TypeSettings => ({
  approval: false,
  backdating: "none",
  counting: { per: "occasion", unit: "days", proRate: false, gives },
});

describe("what the server refuses in a Policy's dialogs", () => {
  it("keeps the Full-time week and the Standard day that were typed", async () => {
    const changed = { ok: false, failure: "notFound" } as const;
    vi.spyOn(policies, "setFullTimeWeek").mockResolvedValue(changed);
    vi.spyOn(policies, "setStandardDay").mockResolvedValue(changed);
    await addedPolicy("TV");
    open("/policies/TV");

    const week = await openCell("Tuvalu", /^Full-time week: /);
    type(week, "Days a week", "4");
    type(week, "Hours", "30");
    type(week, "Minutes", "15");
    await press(week, "Save");
    expect(await week.findByRole("alert")).toBeVisible();
    expect(week.getByLabelText("Days a week")).toHaveValue(4);
    expect(week.getByLabelText("Hours")).toHaveValue(30);
    expect(week.getByLabelText("Minutes")).toHaveValue(15);
    fireEvent.click(week.getByRole("button", { name: "Cancel" }));

    const day = await openCell("Tuvalu", /^Standard day: /);
    type(day, "Hours", "7");
    type(day, "Minutes", "30");
    await press(day, "Save");
    expect(await day.findByRole("alert")).toBeVisible();
    expect(day.getByLabelText("Hours")).toHaveValue(7);
    expect(day.getByLabelText("Minutes")).toHaveValue(30);
  });

  it("says whether an Occasion is given as Cases beside that choice", async () => {
    await offered("Given leave", perOccasion(anAmount));
    await addedPolicy("KI");
    refusing({ occasionGives: "Choose how it’s given" })();
    open("/policies/KI");
    const form = await openCell("Kiribati", /^Given leave: /);
    await press(form, "Save");

    expect(await form.findAllByText("Choose how it’s given")).toHaveLength(1);
    expect(
      form.getByRole("radiogroup", {
        name: "Given as",
        description: /Choose how it’s given/,
      }),
    ).toBeInvalid();
  });

  it("stays with its Step where the one before is removed meanwhile", async () => {
    const { counting, ...rest } = perYear(20);
    await offered("Refused steps leave", {
      ...rest,
      counting: {
        ...counting,
        steps: {
          countFrom: "next",
          list: [
            { months: 24, allowance: 22 },
            { months: 60, allowance: 25 },
            { months: 120, allowance: 28 },
          ],
        },
      } as TypeSettings["counting"],
    });
    await addedPolicy("NR");
    const refuse = refusing({ "steps.1": "Not this Step" });
    open("/policies/NR");
    const form = await openCell("Nauru", /^Refused steps leave’s Steps: /);
    await press(form, "Save");
    fireEvent.click(form.getByRole("button", { name: "Remove Step 1" }));
    expect(form.getByLabelText("Step 1, Allowance")).toHaveValue(25);
    refuse();

    await form.findByText("Not this Step");
    const [first, second] = within(
      form.getByRole("list", { name: "Steps" }),
    ).getAllByRole("listitem");
    expect(within(first!).getByText("Not this Step")).toBeVisible();
    expect(within(second!).queryByText("Not this Step")).toBeNull();
  });

  it("stays with its Case where the Cases change order meanwhile", async () => {
    await offered(
      "Refused cases leave",
      perOccasion({
        cases: [
          { name: "Marriage", ...anAmount },
          { name: "Moving", ...anAmount },
        ],
      }),
    );
    await addedPolicy("WS");
    const refuse = refusing({ "cases.1.occasionAllowance": "Not this much" });
    open("/policies/WS");
    const form = await openCell("Samoa", /^Refused cases leave’s Cases: /);
    fireEvent.click(form.getByRole("button", { name: /^Moving/ }));
    await press(form, "Save");
    fireEvent.click(form.getByRole("button", { name: "Move up" }));
    refuse();

    await form.findByText("Not this much");
    const [first, second] = within(
      form.getByRole("list", { name: "Cases" }),
    ).getAllByRole("listitem");
    expect(within(first!).getByText("Not this much")).toBeVisible();
    expect(within(first!).getByLabelText("Allowance")).toBeInvalid();
    expect(within(second!).queryByText(/putting right/)).toBeNull();
  });
});
