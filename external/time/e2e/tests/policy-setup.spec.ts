import type { Locator, Page } from "@playwright/test";

import { timeUrl } from "../config.ts";
import { expect, open, sidewaysScroll, test } from "../test.ts";

// What only a browser lays out of the page that sets a Policy up, as alice,
// the Administrator: its bar, which never moves, its marks, and one screen
// at a time on a phone. It sets the Philippines' up, which the suite's seed
// leaves unmade, and adds nothing, but for Kenya's, added with the keyboard.

const setup = `${timeUrl}/policies/set-up/PH`;

/** The setting named `name` in the list. */
const item = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("listitem", { name, exact: true })
    .getByRole("button");

/** The parts of the page, within Time's own, that would scroll by themselves. */
const scrolling = (page: Page) =>
  page
    .getByRole("main")
    .last()
    .locator("*")
    .evaluateAll((all) =>
      all
        .filter((one) => /auto|scroll/.test(getComputedStyle(one).overflowY))
        .map((one) => one.outerHTML.slice(0, 200)),
    );

test("goes through every setting with Next, which never moves, changing nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, setup);
  const next = page.getByRole("button", { name: "Next", exact: true });
  const add = page.getByRole("button", { name: "Add Policy" });
  const place = (await next.boundingBox())!;
  const heading = page
    .getByRole("main")
    .last()
    .getByRole("heading", { level: 3 });
  const listed = await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("listitem")
    .count();
  for (let step = 0; step < listed; step++) {
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await next.boundingBox()).toEqual(place);
    expect(await scrolling(page)).toEqual([]);
    const was = await heading.last().textContent();
    await next.click();
    await expect(heading.last()).not.toHaveText(was!);
  }
  await expect(add).toBeInViewport({ ratio: 1 });
  expect(await add.boundingBox()).toEqual(place);
  await expect(page.getByText("0 changes")).toBeVisible();
});

test("brings what's refused into view, and marks what's set here, in light and dark", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await open(page, setup);
  await item(page, "Annual leave").click();
  await page.getByRole("button", { name: "Set here", exact: true }).click();
  const allowance = page.getByRole("spinbutton", {
    name: "Allowance",
    exact: true,
  });
  await allowance.fill("1000");
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const review = page.getByRole("button", { name: /^Review/ });
  await expect(review).toBeInViewport({ ratio: 1 });
  expect(await scrolling(page)).toEqual([]);
  await review.click();
  await expect(allowance).toBeInViewport({ ratio: 1 });
  await expect(allowance).toHaveAccessibleDescription(/366/);

  await allowance.fill("30");
  await item(page, "Sickness").click();
  // Its own, not Annual leave's, which shows until it's been checked.
  await expect(
    page.getByRole("heading", { name: "Sickness", level: 3 }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Withdrawn", exact: true }).click();
  await item(page, "Holidays").click();
  const bar = (name: string) =>
    item(page, name).evaluate((one) => getComputedStyle(one).borderLeftColor);
  for (const theme of ["light", "dark"]) {
    await page.evaluate(
      (dark) => document.documentElement.classList.toggle("dark", dark),
      theme === "dark",
    );
    const plain = await bar("Timesheet");
    await expect.poll(() => bar("Annual leave")).not.toBe(plain);
    await expect.poll(() => bar("Sickness")).not.toBe(plain);
  }
  // In words too, as a colour alone says nothing to some.
  await expect(item(page, "Annual leave")).toContainText("changed");
  await expect(item(page, "Sickness")).toContainText("Withdrawn here");
});

test("keeps what's typed at the keyboard", async ({ page }) => {
  await open(page, setup);
  await item(page, "Annual leave").click();
  await page.getByRole("button", { name: "Set here", exact: true }).click();
  const allowance = page.getByRole("spinbutton", {
    name: "Allowance",
    exact: true,
  });
  await allowance.press("ControlOrMeta+a");
  // Real keys, not `fill`: React can render between a real event's listeners,
  // which it can't for one a script dispatches.
  await allowance.pressSequentially("27");
  await expect(allowance).toHaveValue("27");
  await allowance.press("ArrowUp");
  await expect(allowance).toHaveValue("27.5");
});

/** Presses `key`, Tab unless it says, until `to` has focus. */
async function reach(page: Page, to: Locator, key = "Tab") {
  for (let presses = 0; presses < 80; presses++) {
    if (await to.evaluate((one) => one === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(to).toBeFocused();
}

test("is finished with the keyboard alone, focus going to what's next at each step", async ({
  page,
}) => {
  await open(page, `${timeUrl}/policies/set-up/KE`);
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: true });
  const press = async (to: Locator, key = "Tab") => {
    await reach(page, to, key);
    await page.keyboard.press("Enter");
  };
  const isAt = (name: string) =>
    expect(
      page.getByRole("heading", { name, level: 3, exact: true }),
    ).toBeFocused();

  // Where to start, by the arrows.
  const nothing = page.getByRole("radio", { name: /^Nothing/ });
  const template = page.getByRole("radio", { name: /template/ });
  await reach(page, nothing);
  await page.keyboard.press("ArrowDown");
  await expect(template).toBeFocused();
  await expect(template).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await expect(nothing).toBeChecked();

  // A setting, by Next, and its fields.
  await press(button("Next"));
  await isAt("Leave year starts");
  await press(button("Set here"));
  await expect(button("Set here")).toBeFocused();
  await reach(page, page.getByRole("spinbutton", { name: "Day" }));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("6");
  await press(page.getByRole("combobox", { name: "Month" }));
  await expect(page.getByRole("option", { name: "January" })).toBeFocused();
  await page.keyboard.type("April");
  await expect(page.getByRole("option", { name: "April" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Month" })).toBeFocused();
  await press(button("Next"));
  await isAt("Holidays");
  await expect(item(page, "Leave year starts")).toContainText("6 April");

  // Another from the list, refused and put right.
  await press(item(page, "Annual leave"), "Shift+Tab");
  await isAt("Annual leave");
  await press(button("Set here"));
  const allowance = page.getByRole("spinbutton", {
    name: "Allowance",
    exact: true,
  });
  await reach(page, allowance);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("1000");
  await press(button("Next"));
  await expect(allowance).toBeFocused();
  await expect(allowance).toHaveAccessibleDescription(/366/);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("30");

  // Its Steps, in a tab before its fields.
  await press(button("Steps"), "Shift+Tab");
  await isAt("Annual leave’s Steps");
  await press(item(page, "Sickness"), "Shift+Tab");
  await isAt("Sickness");
  await press(button("Withdrawn"));
  await expect(button("Withdrawn")).toBeFocused();

  // Leaving, and staying after all.
  const back = page.getByRole("link", { name: "Back to Policies" });
  await press(back, "Shift+Tab");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(button("Stay")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(back).toBeFocused();

  await press(button(/^Review 3 changes$/));
  await isAt("Review");
  await expect(
    page.getByRole("list", { name: "Changes" }).getByRole("listitem"),
  ).toHaveCount(3);
  await press(button("Add Policy"));
  await expect(page).toHaveURL(`${timeUrl}/policies/KE`);
  await expect(
    page.getByRole("region", { name: /^Notifications/ }).getByRole("status"),
  ).toContainText("Added Kenya’s Policy");
});

test("gives focus back to Add where adding fails, its button having been disabled", async ({
  page,
}) => {
  await open(page, setup);
  await page.getByRole("button", { name: /^Review/ }).click();
  const add = page.getByRole("button", { name: "Add Policy" });
  await expect(add).toBeEnabled();
  let fail = () => {};
  const failing = new Promise<void>((resolve) => (fail = resolve));
  await page.route("**/policies/PH*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await failing;
    await route.abort();
  });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(add).toBeDisabled();
  await expect(add).not.toBeFocused();
  fail();
  await expect(
    page.getByRole("region", { name: /^Notifications/ }).getByRole("alert"),
  ).toContainText("Couldn’t add the Philippines’ Policy");
  await expect(add).toBeFocused();
});

test("keeps what a Type is here, and its tabs, where they are", async ({
  page,
}) => {
  await open(page, setup);
  await item(page, "Annual leave").click();
  const ways = page.getByRole("group", { name: "What Annual leave is here" });
  const tabs = page.getByRole("navigation", { name: "Parts of Annual leave" });
  /** Down the page, however far it's scrolled. */
  const down = () =>
    Promise.all(
      [ways, tabs].map((one) =>
        one.evaluate((at) => at.getBoundingClientRect().top + scrollY),
      ),
    );
  const [waysAt, tabsAt] = await down();
  expect(waysAt).toBeLessThan(tabsAt!);
  await tabs.getByRole("button", { name: "Steps" }).click();
  await expect(
    page.getByRole("heading", { name: "Annual leave’s Steps", level: 3 }),
  ).toBeVisible();
  expect(await down()).toEqual([waysAt, tabsAt]);
  await ways.getByRole("button", { name: "Withdrawn" }).click();
  await expect(tabs).toBeHidden();
  expect(
    await ways.evaluate((at) => at.getBoundingClientRect().top + scrollY),
  ).toBe(waysAt);
});

for (const width of [1280, 1024, 810, 768, 390]) {
  test(`keeps the Leave year's preview inside the page, ${width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1080 });
    await open(page, setup);
    await item(page, "Leave year starts").click();
    await page.getByRole("button", { name: "Set here", exact: true }).click();
    await page
      .getByRole("radio", { name: "By each Worker’s Start date" })
      .click();
    const preview = page.getByRole("region", { name: "Preview" });
    const box = (await preview.boundingBox())!;
    for (const field of [
      preview.getByLabel("Someone who starts on"),
      preview.getByRole("combobox", { name: "would have, of" }),
    ]) {
      const inside = (await field.boundingBox())!;
      expect(inside.x).toBeGreaterThan(box.x);
      expect(inside.x + inside.width).toBeLessThan(box.x + box.width);
    }
    // Beside the settings or under them, never over them.
    const starts = (await page
      .getByRole("combobox", { name: "Starts" })
      .boundingBox())!;
    expect(
      starts.x + starts.width <= box.x || starts.y + starts.height <= box.y,
    ).toBe(true);
    expect(await sidewaysScroll(page)).toBe(0);
  });
}

for (const width of [390, 320]) {
  test(`shows the list, then a setting on a screen of its own, ${width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, setup);
    const list = page.getByRole("navigation", { name: "Settings" });
    const review = page.getByRole("button", { name: /^Review/ });
    const next = page.getByRole("button", { name: "Next", exact: true });
    await expect(list).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await sidewaysScroll(page)).toBe(0);

    await next.click();
    await expect(list).toBeHidden();
    await page.getByRole("radio", { name: /template/ }).check();
    await expect(page.getByRole("list", { name: "Sources" })).toBeVisible();
    await expect(next).toBeInViewport({ ratio: 1 });
    await expect(review).toBeInViewport({ ratio: 1 });
    expect(await sidewaysScroll(page)).toBe(0);

    for (const name of ["Leave year starts", "Annual leave"]) {
      await page.getByRole("button", { name: "Back to all settings" }).click();
      await expect(list).toBeVisible();
      await item(page, name).click();
      await expect(page.getByRole("heading", { name, level: 3 })).toBeVisible();
      await expect(next).toBeInViewport({ ratio: 1 });
      expect(await sidewaysScroll(page)).toBe(0);
    }
    await page.getByRole("button", { name: "Steps", exact: true }).click();
    await page.getByRole("button", { name: "Add a Step" }).click();
    expect(await sidewaysScroll(page)).toBe(0);
    await page
      .getByRole("button", { name: /^Remove Step/ })
      .last()
      .click();
    await review.click();
    await expect(
      page.getByRole("button", { name: "Add Policy" }),
    ).toBeInViewport({ ratio: 1 });
    expect(await sidewaysScroll(page)).toBe(0);
  });
}
