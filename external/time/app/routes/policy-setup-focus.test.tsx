import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { perYear, policyPages } from "../test/policy-page";
import {
  choose,
  chosen,
  review,
  row,
  setHere,
  setupPage,
  type,
  type Scope,
} from "../test/policy-setup";
import { press } from "../test/press";
import { location } from "../test/render";

// Where focus goes in setting a Policy up, so that it can be done with the
// keyboard alone: never nowhere, and always where what's next is. Each case
// has a Country of its own. `policy-setup.spec.ts` does it with real keys.

const { policies, open, offered } = await policyPages();

afterEach(() => vi.unstubAllGlobals());

async function setUp(country: string) {
  open(`/policies/set-up/${country}`);
  return setupPage();
}

const headed = (page: Scope, name: string) =>
  page.getByRole("heading", { name, level: 3 });

describe("focus in setting a Policy up", () => {
  it("goes to the heading of each setting gone to, and of the review", async () => {
    const page = await setUp("GH");
    // Opening it takes none: it's nobody's move.
    expect(headed(page, "Start from")).not.toHaveFocus();
    await press(page, "Next");
    expect(headed(page, "Leave year starts")).toHaveFocus();
    await press(page, "Back");
    expect(headed(page, "Start from")).toHaveFocus();
    await choose(page, "Holidays");
    expect(headed(page, "Holidays")).toHaveFocus();
    await review(page);
    expect(headed(page, "Review")).toHaveFocus();
  });

  it("goes to a Type's Steps and its Cases, and back from either", async () => {
    const leave = await offered("Focused leave");
    const page = await setUp("GH");
    const settings = await setHere(page, leave.name);
    await press(page, "Steps");
    await chosen(page, `${leave.name}’s Steps`);
    expect(headed(page, `${leave.name}’s Steps`)).toHaveFocus();
    await press(page, "Settings");
    await chosen(page, leave.name);
    expect(headed(page, leave.name)).toHaveFocus();

    fireEvent.click(settings.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(settings.getByRole("radio", { name: /^A list of Cases/ }));
    await press(page, "Next");
    expect(
      await page.findByRole("heading", {
        name: `${leave.name}’s Cases`,
        level: 4,
      }),
    ).toHaveFocus();
    await press(page, "Back");
    await waitFor(() => expect(headed(page, leave.name)).toHaveFocus());
  });

  it("goes to what's wrong in a setting, and on once it's left as it was", async () => {
    const leave = await offered("Focused refusal");
    const page = await setUp("GH");
    type(await setHere(page, leave.name), "Allowance", "1000");
    await press(page, "Next");
    expect(page.getByRole("spinbutton", { name: "Allowance" })).toHaveFocus();
    await press(page, "leave it as it was");
    await waitFor(() =>
      expect(page.queryByRole("region", { name: leave.name })).toBeNull(),
    );
    expect(document.activeElement).toHaveAttribute("id", "chosen-setting");
  });

  it("goes to why the Policy wasn't added, and stays on Add where nothing was said", async () => {
    const page = await setUp("GM");
    await review(page);
    const added = await policies.addPolicy({
      country: "GM",
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error("The Gambia was refused");
    await policies.setTimesheet(added.value.id, { state: "optional" });
    page.getByRole("button", { name: "Add Policy" }).focus();
    await press(page, "Add Policy");
    const why = await page.findByRole("alert");
    expect(why).toHaveTextContent(/^There’s a Policy there already/);
    await waitFor(() => expect(why).toHaveFocus());
  });

  it("goes back to what would have left the page", async () => {
    await offered("Focused staying", perYear(20));
    const page = await setUp("GH");
    await press(await choose(page, "Focused staying"), "Withdrawn");
    const back = page.getByRole("link", { name: "Back to Policies" });
    back.focus();
    fireEvent.click(back);
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByRole("button", { name: "Stay" })).toHaveFocus();
    fireEvent.click(dialog.getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(back).toHaveFocus());
    expect(location()).toBe("/policies/set-up/GH");
  });

  it("goes between the list and a setting on a phone, which shows one of them", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const page = await setUp("GH");
    await choose(page, "Holidays");
    expect(headed(page, "Holidays")).toHaveFocus();
    await press(page, "Back to all settings");
    expect(row(page, "Holidays").getByRole("button")).toHaveFocus();
    await review(page);
    // The review isn't in the list.
    await press(page, "Back to all settings");
    expect(page.getByRole("navigation", { name: "Settings" })).toHaveFocus();
  });
});
