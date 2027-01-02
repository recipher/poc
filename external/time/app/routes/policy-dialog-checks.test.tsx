import { expectNoToast, findToast } from "@poc/ui/testing";
import { fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TypeSettings } from "../lib/policies";
import { dialog, grid, perYear, policyPages } from "../test/policy-page";
import { type } from "../test/policy-setup";
import { press } from "../test/press";

// A Policy's dialogs say what's wrong beside each field, in the browser.
// Each case uses its own Countries and Types, so none clashes with another's.

const { policies, open, offered, addedPolicy } = await policyPages();

const openCell = async (policy: string, name: RegExp) => {
  fireEvent.click(await (await grid(policy)).findByRole("button", { name }));
  return dialog();
};

describe("a Policy's dialogs", () => {
  it("say what's wrong beside the field and go to it, sending nothing, and toast once it's saved", async () => {
    const save = vi.spyOn(policies, "setPolicyTypePart");
    await offered("Checked leave");
    await addedPolicy("BT");
    open("/policies/BT");
    const form = await openCell("Bhutan", /^Checked leave: /);
    type(form, "Allowance", "1000");
    await press(form, "Save");

    const allowance = form.getByRole("spinbutton", {
      name: "Allowance",
      description: /366/,
    });
    expect(allowance).toBeInvalid();
    expect(allowance).toHaveFocus();
    await expectNoToast();
    expect(save).not.toHaveBeenCalled();

    type(form, "Allowance", "21");
    expect(allowance).toBeValid();
    await press(form, "Save");
    expect(await findToast("status")).toHaveTextContent(
      "Saved Checked leave’s settings",
    );
    expect(save).toHaveBeenCalledOnce();
  });

  it("tie a Step's error to its own line, wherever it's moved to", async () => {
    const { counting, ...rest } = perYear(20);
    await offered("Checked steps leave", {
      ...rest,
      counting: {
        ...counting,
        steps: {
          countFrom: "next",
          list: [
            { months: 24, allowance: 22 },
            { months: 60, allowance: 25 },
          ],
        },
      } as TypeSettings["counting"],
    });
    await addedPolicy("NP");
    open("/policies/NP");
    const form = await openCell("Nepal", /^Checked steps leave’s Steps: /);
    type(form, "Step 2, Allowance", "21");
    await press(form, "Save");

    expect(form.getByLabelText("Step 1, Allowance")).toBeValid();
    const wrong = form.getByLabelText("Step 2, Allowance");
    expect(wrong).toBeInvalid();
    expect(wrong).toHaveAccessibleDescription(/22/);

    type(form, "Step 2, Allowance", "26");
    await waitFor(() => expect(wrong).toBeValid());
  });

  it("open a closed Case that's wrong, and go to what is", async () => {
    const one = { deadline: null, mostBlocks: null };
    await offered("Checked cases leave", {
      approval: false,
      backdating: "none",
      counting: {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: {
          cases: [
            { name: "Marriage", allowance: 3, ...one },
            { name: "Moving", allowance: 1, ...one },
          ],
        },
      },
    });
    await addedPolicy("MN");
    open("/policies/MN");
    const form = await openCell("Mongolia", /^Checked cases leave’s Cases: /);
    fireEvent.click(form.getByRole("button", { name: /^Marriage/ }));
    fireEvent.change(form.getByLabelText("Case’s name"), {
      target: { value: "" },
    });
    fireEvent.click(form.getByRole("button", { name: /^Moving/ }));
    await press(form, "Save");

    const name = form.getByLabelText("Case’s name");
    expect(name).toHaveValue("");
    expect(name).toBeInvalid();
    expect(name).toHaveFocus();
  });
});
