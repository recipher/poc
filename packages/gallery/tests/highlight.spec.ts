/** The mark on the highlighted item of a menu or list (`highlight-mark`). */
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

const itemsOf = (page: Page) =>
  page.locator("[role^=menuitem], [role=option]").filter({ visible: true });

/** The text of every item that carries the mark, in the page's order. */
const marked = (page: Page) =>
  itemsOf(page).evaluateAll((items) =>
    items
      .filter((item) => {
        const mark = getComputedStyle(item, "::before");
        return mark.content === '""' && mark.borderInlineStartWidth === "2px";
      })
      .map((item) => item.textContent),
  );

/** Where every item is, with the text and icons in it. */
const places = (page: Page) =>
  itemsOf(page).evaluateAll((items) =>
    items.map((item) => {
      const text = document.createRange();
      text.selectNodeContents(item);
      return [item, text, ...item.querySelectorAll("*")].map((part) =>
        JSON.stringify(part.getBoundingClientRect()),
      );
    }),
  );

async function expectMoves(
  page: Page,
  moves: readonly (readonly [move: () => Promise<void>, on: string])[],
) {
  const before = await places(page);
  for (const [move, on] of moves) {
    await move();
    await expect.poll(() => marked(page)).toEqual([on]);
    expect(await places(page)).toEqual(before);
  }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

const press = (page: Page, key: string) => () => page.keyboard.press(key);
const hover = (item: Locator) => () => item.hover();
/** Where an item is, even one that lets the pointer through. */
const over = (page: Page, item: Locator) => async () => {
  const { x, y, width, height } = (await item.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
};

test("a menu marks the item the keys or pointer are on", async ({
  mount,
  page,
}) => {
  await mount("dropdown-menu/Open");
  await expect(page.getByRole("menu")).toBeFocused();
  const item = (name: string) => page.getByRole("menuitem", { name });
  await expectMoves(page, [
    [press(page, "ArrowDown"), "Edit⌘E"],
    [press(page, "ArrowDown"), "Copy the address"],
    // Past the one that can’t be chosen.
    [press(page, "ArrowDown"), "Delete"],
    [hover(item("Edit")), "Edit⌘E"],
    [hover(item("Delete")), "Delete"],
  ]);
  await over(page, item("Change the Pay group"))();
  await expect.poll(() => marked(page)).toEqual([]);
});

test("a menu marks a choice, ticked or not", async ({ mount, page }) => {
  await mount("dropdown-menu/Choices");
  await expect(page.getByRole("menu")).toBeFocused();
  await expectMoves(page, [
    [press(page, "ArrowDown"), "Active"],
    [press(page, "ArrowDown"), "Archived"],
    [press(page, "ArrowDown"), "Name"],
    [hover(page.getByText("Start date")), "Start date"],
  ]);
});

test("a menu keeps the mark on what opened its submenu", async ({
  mount,
  page,
}) => {
  await mount("dropdown-menu/SubmenuOpen");
  await expect.poll(() => marked(page)).toEqual(["Move to"]);
  await page.getByRole("menuitem", { name: "Weekly" }).focus();
  await expect.poll(() => marked(page)).toEqual(["Move to", "Weekly"]);
});

test("a select marks the option the keys or pointer are on", async ({
  mount,
  page,
}) => {
  await mount("select/OpenBelow");
  const option = (name: string) => page.getByRole("option", { name });
  await expect(option("Monthly")).toBeFocused();
  await expect.poll(() => marked(page)).toEqual(["Monthly"]);
  await expectMoves(page, [
    [press(page, "ArrowUp"), "Fortnightly"],
    [hover(option("Weekly")), "Weekly"],
    [hover(option("Monthly")), "Monthly"],
  ]);
});

test("a command list marks the option the keys or pointer are on", async ({
  mount,
  page,
}) => {
  await mount("command/List");
  await expect.poll(() => marked(page)).toEqual(["Workers⌘W"]);
  await page.getByPlaceholder("Search").focus();
  const option = (name: string) => page.getByRole("option", { name });
  await expectMoves(page, [
    [press(page, "ArrowDown"), "Holidays⌘H"],
    [press(page, "ArrowDown"), "Active"],
    [hover(option("Archived")), "Archived"],
    // It lets the pointer through, and the mark stays where it was.
    [over(page, option("Blocked")), "Archived"],
  ]);
});

for (const part of ["combobox", "multi-combobox"])
  test(`a ${part} marks one option`, async ({ mount, page }) => {
    await mount(`${part}/Open`);
    await expect.poll(async () => (await marked(page)).length).toBe(1);
    const [first] = await marked(page);
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => marked(page)).not.toEqual([first]);
    expect(await marked(page)).toHaveLength(1);
  });

test("a time picker marks the time the keys or pointer are on, but for the one chosen", async ({
  mount,
  page,
}) => {
  await mount("time-picker/OpenWithNoTime");
  const hours = page.getByRole("listbox", { name: "Hour" });
  const hour = (name: string) =>
    hours.getByRole("option", { name, exact: true });
  await expect(hours).toBeFocused();
  // In the one column, as the keys aren’t on the other.
  await expect.poll(() => marked(page)).toEqual(["00"]);
  const before = await places(page);
  await hour("02").hover();
  await expect.poll(() => marked(page)).toEqual(["00", "02"]);
  expect(await places(page)).toEqual(before);

  // Chosen, it has a fill of its own and the focus ring.
  await hour("02").click();
  await expect(hour("02")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => marked(page)).toEqual([]);
});

test("a time picker doesn’t mark a time outside its limits", async ({
  mount,
  page,
}) => {
  await mount("time-picker/OpenWithLimits");
  const hours = page.getByRole("listbox", { name: "Hour" });
  await expect(hours).toBeFocused();
  await over(page, hours.getByRole("option", { disabled: true }).last())();
  await expect.poll(() => marked(page)).toEqual([]);
});
