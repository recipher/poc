import type { Locator } from "@playwright/test";

import { entitiesUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

/** Each row's name, as the form shows it: its Name, or the Pay date's. */
async function order(milestones: Locator) {
  const names: string[] = [];
  for (const row of await milestones.getByRole("listitem").all()) {
    const name = row.getByLabel("Name");
    names.push(
      (await name.count())
        ? await name.inputValue()
        : await row.locator("[data-name]").innerText(),
    );
  }
  return names;
}

test("an Administrator drags a Milestone across the Pay date by keyboard, and it saves on the Pay date's other side, keeping its gap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });

  await open(
    page,
    `${entitiesUrl}/milestones/new?frequency=weekly&kind=internal`,
  );
  const form = page.getByRole("region", { name: "Selected milestone set" });
  await expect(
    form.getByRole("heading", { name: "Add a milestone set" }),
  ).toBeVisible();
  await form
    .getByRole("group", { name: "Milestone set" })
    .getByLabel("Name")
    .fill("Weekly dragged");

  // Approval, then Cutoff, before the Pay date.
  const addBefore = form.getByRole("button", {
    name: "Add milestone before the pay date",
  });
  const milestones = form.getByRole("list", { name: "Milestones" });
  const rowAt = (index: number) => milestones.getByRole("listitem").nth(index);
  await addBefore.click();
  await addBefore.click();
  for (const [index, name, days] of [
    [0, "Approval", "1"],
    [1, "Cutoff", "2"],
  ] as const) {
    await rowAt(index).getByLabel("Name").fill(name);
    await rowAt(index).getByLabel("Days").fill(days);
    await rowAt(index).getByRole("checkbox", { name: "Legal entity" }).check();
  }
  expect(await order(milestones)).toEqual(["Approval", "Cutoff", "Pay date"]);

  // Picked up by its handle, moved down over Cutoff, then the Pay date,
  // each key once the one before has landed, as its announcement says. The
  // form is taller than the window, so each move smooth-scrolls the page,
  // and the row moves with it; a key pressed mid-scroll moves it short.
  // dnd-kit listens for the moving keys only from a task after the pick up,
  // which one more task waits out.
  const announced = page.locator("[id^=DndLiveRegion]");
  await rowAt(0).getByRole("button", { name: "Drag to reorder" }).focus();
  await page.keyboard.press("Space");
  await expect(announced).toHaveText("Approval is over Approval.");
  await page.evaluate(() => new Promise((done) => setTimeout(done)));
  await page.keyboard.press("ArrowDown");
  await expect(announced).toHaveText("Approval is over Cutoff.");
  await page.keyboard.press("ArrowDown");
  await expect(announced).toHaveText("Approval is over Pay date.");
  await page.keyboard.press("Space");

  await expect
    .poll(() => order(milestones))
    .toEqual(["Cutoff", "Pay date", "Approval"]);
  await expect(
    rowAt(2).locator('input[type="hidden"][name$="side"]'),
  ).toHaveValue("after");
  await expect(rowAt(2).getByLabel("Days")).toHaveValue("1");

  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Weekly dragged")).toBeVisible();
  const saved = page.getByRole("article");
  await expect(saved).toContainText("2 days before Pay date");
  await expect(saved).toContainText("1 day after Pay date");
});
