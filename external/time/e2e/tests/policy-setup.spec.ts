import type { Page } from "@playwright/test";

import { timeUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// What only a browser lays out of the page that sets a Policy up, as alice,
// the Administrator: its bar, which never moves, its colours, and one screen
// at a time on a phone. It sets the Philippines' up, which the suite's seed
// leaves unmade, and adds nothing.

const setup = `${timeUrl}/policies/set-up/PH`;

/** The setting named `name` in the list. */
const item = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("listitem", { name, exact: true })
    .getByRole("button");

/** How far the page scrolls sideways. */
const over = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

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

test("brings what's refused into view, and shows changes green and what's withdrawn amber, in light and dark", async ({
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
  /** Which of red, green and blue is strongest, then next, in an item's bar. */
  const bar = (name: string) =>
    item(page, name).evaluate((one) => {
      const context = document
        .createElement("canvas")
        .getContext("2d", { willReadFrequently: true })!;
      context.fillStyle = getComputedStyle(one).borderLeftColor;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      const parts: [string, number][] = [
        ["red", r!],
        ["green", g!],
        ["blue", b!],
      ];
      return parts.sort((x, y) => y[1] - x[1]).map(([colour]) => colour);
    });
  for (const theme of ["light", "dark"]) {
    await page.evaluate(
      (dark) => document.documentElement.classList.toggle("dark", dark),
      theme === "dark",
    );
    await expect.poll(async () => (await bar("Annual leave"))[0]).toBe("green");
    await expect.poll(() => bar("Sickness")).toEqual(["red", "green", "blue"]);
  }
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
    // At 768 px the App header is itself too wide, on every page of Time's.
    const before = await over(page);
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
    expect(await over(page)).toBe(before);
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
    expect(await over(page)).toBe(0);

    await next.click();
    await expect(list).toBeHidden();
    await page.getByRole("radio", { name: /template/ }).check();
    await expect(page.getByRole("list", { name: "Sources" })).toBeVisible();
    await expect(next).toBeInViewport({ ratio: 1 });
    await expect(review).toBeInViewport({ ratio: 1 });
    expect(await over(page)).toBe(0);

    for (const name of ["Leave year starts", "Annual leave"]) {
      await page.getByRole("button", { name: "All settings" }).click();
      await expect(list).toBeVisible();
      await item(page, name).click();
      await expect(page.getByRole("heading", { name, level: 3 })).toBeVisible();
      await expect(next).toBeInViewport({ ratio: 1 });
      expect(await over(page)).toBe(0);
    }
    await page.getByRole("button", { name: "Steps", exact: true }).click();
    await page.getByRole("button", { name: "Add a Step" }).click();
    expect(await over(page)).toBe(0);
    await page
      .getByRole("button", { name: /^Remove Step/ })
      .last()
      .click();
    await review.click();
    await expect(
      page.getByRole("button", { name: "Add Policy" }),
    ).toBeInViewport({ ratio: 1 });
    expect(await over(page)).toBe(0);
  });
}
