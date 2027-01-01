import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/** How many animations would be seen to move, here and now. */
const moving = (page: Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((animation) => {
        const { duration, iterations } = animation.effect!.getComputedTiming();
        return Number(duration) * iterations! > 1;
      }).length,
  );

test("only spinners move when a device asks for less motion", async ({
  mount,
  page,
}) => {
  await mount("skeleton/Shapes");
  expect(await moving(page)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await moving(page)).toBe(0);

  await mount("spinner/Sizes");
  expect(await moving(page)).toBeGreaterThan(0);
});

test("a dialog still opens and closes with less motion", async ({
  mount,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mount("dialog/Open");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});
