/** Where focus goes, and what the keys do, in each part that handles them. */
import { expect, test } from "@playwright/test";

import { viewportOf } from "./examples.ts";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime("2027-03-15T10:00:00Z");
});

test("a time picker’s arrow keys choose and change column, and Enter closes it", async ({
  mount,
  page,
}) => {
  await mount("time-picker/Closed");
  const trigger = page.getByRole("button", { name: /^A time/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const hour = page.getByRole("listbox", { name: "Hour" });
  const minute = page.getByRole("listbox", { name: "Minute" });
  await expect(hour).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(minute).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(hour).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("10:00");
});

test("Tab stays in a time picker, and Escape leaves it", async ({
  mount,
  page,
}) => {
  await mount("time-picker/Closed");
  const trigger = page.getByRole("button", { name: /^A time/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const hour = page.getByRole("listbox", { name: "Hour" });
  await expect(hour).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(hour).not.toBeFocused();
  await expect(page.getByRole("dialog").locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(hour).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("arrow keys step a typed time, and Alt+ArrowDown opens its columns", async ({
  mount,
  page,
}) => {
  await mount("time-picker/Typed");
  const field = page.getByRole("textbox", { name: "A time" });
  await field.focus();
  await page.keyboard.press("ArrowUp");
  await expect(field).toHaveValue("09:31");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(page.getByRole("listbox", { name: "Hour" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox", { name: "Hour" })).toBeHidden();
});

test("a date picker’s arrow keys move by a day and a week, then on a month", async ({
  mount,
  page,
}) => {
  await mount("date-picker/Closed");
  const trigger = page.getByRole("button", { name: /^A date/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("grid")).toBeVisible();

  const day = (name: string) => page.getByRole("button", { name });
  // The lists of months and years, and the two arrows, come before the days.
  for (let stops = 0; stops < 6; stops++) {
    if (await day("Thursday 18 March 2027").evaluate(isFocused)) break;
    await page.keyboard.press("Tab");
  }
  await expect(day("Thursday 18 March 2027")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(day("Friday 19 March 2027")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(day("Friday 26 March 2027")).toBeFocused();
  await page.keyboard.press("PageDown");
  await expect(day("Monday 26 April 2027")).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("grid")).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("26 Apr 2027");
});

const isFocused = (element: Element) => element === document.activeElement;

test("a combobox is searched, chosen from and left by keyboard", async ({
  mount,
  page,
}) => {
  await mount("combobox/Closed");
  const trigger = page.getByRole("combobox", { name: "Nothing chosen" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const search = page.getByPlaceholder("Search by name");
  await expect(search).toBeFocused();
  await page.keyboard.type("har");
  await page.keyboard.press("Enter");
  await expect(search).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("Harbour Foods");

  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("a multi-combobox stays open as options are chosen", async ({
  mount,
  page,
}) => {
  await mount("multi-combobox/Open");
  const search = page.getByRole("dialog").getByRole("combobox");
  await expect(search).toBeFocused();
  const active = page.getByRole("option", { selected: true });
  const before = await active.getAttribute("aria-checked");
  await page.keyboard.press("Enter");
  await expect(active).toHaveAttribute(
    "aria-checked",
    before === "true" ? "false" : "true",
  );
  const first = await active.textContent();
  await page.keyboard.press("ArrowDown");
  await expect(active).not.toHaveText(first!);
  await expect(search).toBeFocused();
});

test("arrow keys move through a menu, where Tab doesn’t leave it", async ({
  mount,
  page,
}) => {
  await mount("dropdown-menu/Open");
  const menu = page.getByRole("menu");
  await expect(menu).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const edit = page.getByRole("menuitem", { name: "Edit" });
  await expect(edit).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(edit).toBeFocused();
  // Past the disabled item.
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(page.getByRole("button", { name: "Actions" })).toBeFocused();
});

test("arrow keys move through a select, where Tab doesn’t leave it", async ({
  mount,
  page,
}) => {
  await mount("select/OpenBelow");
  const option = (name: string) => page.getByRole("option", { name });
  await expect(option("Monthly")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(option("Monthly")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(option("Fortnightly")).toBeFocused();
  await page.keyboard.press("Enter");
  const trigger = page.getByRole("combobox", { name: "Pay frequency" });
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("Fortnightly");
});

for (const part of ["dialog", "sheet"]) {
  test(`a ${part} keeps focus, and gives it back when it closes`, async ({
    mount,
    page,
  }) => {
    await mount(`${part}/Closed`);
    const trigger = page.getByRole("button");
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    const inside = dialog.locator(":focus");
    await expect(inside).toHaveCount(1);
    for (let stops = 0; stops < 6; stops++) {
      await page.keyboard.press("Tab");
      await expect(inside).toHaveCount(1);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
}

test("a popover takes focus, and gives it back when it closes", async ({
  mount,
  page,
}) => {
  await mount("popover/Closed");
  const trigger = page.getByRole("button", { name: "About Pay dates" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Choose dates" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("Ctrl+B closes and opens the sidebar", async ({ mount, page }) => {
  await mount("sidebar/Open");
  const sidebar = page.locator("[data-slot=sidebar]");
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
});

test("an empty list’s button is the first stop, and Enter presses it", async ({
  mount,
  page,
}) => {
  await mount("empty-state/ListCouldntLoad");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Try again" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Tried again")).toBeVisible();

  await mount("empty-state/NothingYetToAddTo");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Add a Worker" })).toBeFocused();
});

test("a list’s focus stays on the row that opens a record beside it", async ({
  mount,
  page,
}) => {
  await mount("list-and-detail/NothingOpen");
  const row = page.getByRole("link", { name: /Ben Okafor/ });
  await row.focus();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Ben Okafor" })).toBeVisible();
  await expect(row).toBeFocused();
  await expect(
    page.getByRole("link", { name: "Back to Workers" }),
  ).toBeHidden();
});

test("on a phone, a list’s focus goes to the record, through the page loaded, and back to the row left", async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 320 });
  await mount("list-and-detail/ListOnAPhone");
  await page.getByRole("link", { name: /Chloe Martin/ }).focus();
  await page.keyboard.press("Enter");
  const record = page.getByRole("region", { name: "Selected Worker" });
  await expect(record).toBeFocused();
  await expect(page.getByText("8 of 14", { exact: true })).toBeVisible();

  const next = page.getByRole("link", { name: "Next Worker" });
  for (let stops = 0; stops < 4; stops++) {
    if (await next.evaluate(isFocused)) break;
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Enter");
  await expect(page.getByText("9 of 14", { exact: true })).toBeVisible();
  await expect(next).toBeFocused();
  // The last of the page loaded, though the list goes on.
  await page.keyboard.press("Enter");
  await expect(page.getByText("10 of 14", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next Worker" }),
  ).toBeDisabled();
  await expect(record).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Back to Workers" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  const row = page.getByRole("link", { name: /Elif Kaya/ });
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport({ ratio: 1 });
});

test("a list’s paging stays at the bottom, clear of the row with focus", async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 320 });
  await mount("list-and-detail/NothingOpen");
  const pages = page.getByRole("navigation", { name: "Pages" });
  const { y, height } = (await pages.boundingBox())!;
  expect(y + height).toBeCloseTo(320, 0);

  const rows = page.getByRole("listitem").getByRole("link");
  await page.getByRole("searchbox").focus();
  for (let at = 0; at < 5; at++) {
    await page.keyboard.press("Tab");
    const row = rows.nth(at);
    await expect(row).toBeFocused();
    const box = (await row.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(
      (await pages.boundingBox())!.y,
    );
  }
});

test("a list’s focus goes to the list when the button pressed goes with its message", async ({
  mount,
  page,
}) => {
  await mount("list-and-detail/NoMatches");
  await page.getByRole("button", { name: "Clear search" }).focus();
  await page.keyboard.press("Enter");

  await expect(page.getByText("Ana Silva")).toBeVisible();
  await expect(page.getByRole("region", { name: "Workers" })).toBeFocused();
});

for (const [id, closes] of [
  ["filters/NoneInUse", "in a popover"],
  ["filters/InUseOnAPhone", "in a sheet on a phone"],
] as const) {
  test(`a list’s filters ${closes} take focus, keep it, and give it back`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(viewportOf(id));
    await mount(id);
    const button = page.getByRole("button", { name: /^Filter/ });
    await button.focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog", { name: "Filter Pay runs" });
    await expect(
      panel.getByRole("combobox", { name: "Account" }),
    ).toBeFocused();

    const archived = panel.getByRole("switch", { name: "Show Archived" });
    const was = await archived.isChecked();
    for (let stops = 0; stops < 3; stops++) await page.keyboard.press("Tab");
    await expect(archived).toBeFocused();
    await page.keyboard.press("Space");
    await expect(archived).toBeChecked({ checked: !was });
    await expect(archived).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
  });
}

test("removing a filter’s chip moves focus to the next, then to the Filter button", async ({
  mount,
  page,
}) => {
  await mount("filters/InUse");
  // As the browser works it out, which jsdom's tests can't see.
  await expect(page.locator("[data-filter-button]")).toHaveAccessibleName(
    "Filter, 3 in use",
  );
  const chip = (name: string) =>
    page.getByRole("button", { name: `Remove filter: ${name}` });
  await chip("Overdue").focus();
  await page.keyboard.press("Enter");
  await expect(chip("Archived")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(chip("Acme Construction")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Filter", exact: true }),
  ).toBeFocused();

  // Inside a list, which has its own place for focus.
  await mount("list-and-detail/ViewsFilterAndLongNames");
  await page.getByRole("button", { name: "Clear filters" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Filter", exact: true }),
  ).toBeFocused();
});

test("removing the last chip over a table filtered in its heads moves focus to the search box", async ({
  mount,
  page,
}) => {
  await mount("filters/InTableHeads");
  await expect(page.locator("[data-filter-button]")).toBeHidden();
  await page.getByRole("button", { name: "Clear filters" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("searchbox")).toBeFocused();
});

test("an old row opens from the keys while the list loads, and the rest is in reach", async ({
  mount,
  page,
}) => {
  await mount("list-and-detail/LoadingSlowly");
  await page.getByRole("searchbox", { name: "Search Workers" }).focus();
  await page.keyboard.press("Tab");
  const first = page.getByRole("link", { name: /Ana Silva/ });
  await expect(first).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ben Okafor" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Ben Okafor/ })).toBeFocused();
});

test("Tab passes over grey rows", async ({ mount, page }) => {
  await mount("list-and-detail/LoadingWithNoRows");
  const search = page.getByRole("searchbox", { name: "Search Workers" });
  await search.focus();
  await page.keyboard.press("Tab");
  await expect(search).not.toBeFocused();
  await expect(
    page.getByRole("region", { name: "Workers" }).locator(":focus"),
  ).toHaveCount(0);
});

test("a Note is typed and sent with Tab and Enter, and one refused goes back to its box", async ({
  mount,
  page,
}) => {
  await mount("notes/CanAdd");
  const box = page.getByRole("textbox", { name: "Add a Note" });
  const add = page.getByRole("button", { name: "Add Note" });
  await page.keyboard.press("Tab");
  await expect(box).toBeFocused();

  await page.keyboard.type("One line");
  await page.keyboard.press("Enter");
  await page.keyboard.type("and another");
  await expect(box).toHaveValue("One line\nand another");

  await box.fill("");
  await page.keyboard.press("Tab");
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(box).toBeFocused();
  await expect(box).toHaveAccessibleDescription("Enter a Note");
});

test("a confirm dialog starts on Cancel, keeps Tab and focus while it runs, and leaves focus on the record", async ({
  mount,
  page,
}) => {
  await mount("confirm-dialog/ArchiveClosed");
  const trigger = page.getByRole("button", { name: "Archive" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Archive Ana Silva?" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Archive" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Archived")).toBeVisible();
  await expect(page.getByRole("region", { name: "Ana Silva" })).toBeFocused();
});

test("a confirm dialog that’s running can’t be closed or left, and one that fails is ready to try again", async ({
  mount,
  page,
}) => {
  await mount("confirm-dialog/Running");
  const dialog = page.getByRole("dialog", { name: "Archive Ana Silva?" });
  const archive = dialog.getByRole("button", { name: "Archive" });
  await expect(archive).toBeDisabled();
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(dialog).toBeFocused();

  await mount("confirm-dialog/Failed");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await archive.focus();
  await page.keyboard.press("Enter");
  await expect(archive).toBeDisabled();
  await expect(archive).toBeFocused();
  await expect(archive).toBeEnabled();
});

test("a confirm dialog that a menu opened gives focus back to the menu’s button", async ({
  mount,
  page,
}) => {
  await mount("confirm-dialog/FromAMenuClosed");
  const menu = page.getByRole("button", { name: "Actions" });
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Archive" })).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", {
    name: "Archive Brightside Monthly?",
  });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(menu).toBeFocused();
});

test("restoring leaves focus on the record", async ({ mount, page }) => {
  await mount("restore-button/Ready");
  const restore = page.getByRole("button", { name: "Restore" });
  await restore.focus();
  await page.keyboard.press("Enter");
  const record = page.getByRole("region", { name: "Ana Silva" });
  await expect(record).toBeFocused();
  await expect(page.getByText("Restored")).toBeVisible();
  await expect(record).toBeFocused();
});

test("Tab reaches each of a Closure’s fields, then the year, then each day’s button, which show without a pointer", async ({
  mount,
  page,
}) => {
  await mount("closures-and-holidays/CanEdit");
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  await button(/^Date/).focus();
  for (const next of [
    page.getByRole("textbox", { name: "Name (optional)" }),
    button("Add Closure"),
    page.getByRole("combobox", { name: "Year" }),
    button("Remove New Year’s Day"),
    button("Restore Holiday on 3 Mar 2027"),
    button("Restore Good Friday"),
    button("Remove Closure on 16 Aug 2027"),
  ]) {
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
  }
  // `toBeVisible` passes for one that's transparent.
  await expect(button("Remove Christmas Day")).toHaveCSS("opacity", "1");
  await expect(button("Remove Christmas Day").locator("xpath=..")).toHaveCSS(
    "opacity",
    "1",
  );
});

test("Add Closure with no date goes to the date, and says so", async ({
  mount,
  page,
}) => {
  await mount("closures-and-holidays/CanEdit");
  await page.getByRole("textbox", { name: "Name (optional)" }).focus();
  await page.keyboard.press("Enter");
  const date = page.getByRole("button", { name: /^Date/ });
  await expect(date).toBeFocused();
  await expect(date).toHaveAttribute("aria-invalid", "true");
  // Said twice: once as its value, once as what's wrong.
  await expect(date).toHaveAccessibleDescription("Choose a date Choose a date");
});
