import AxeBuilder from "@axe-core/playwright";
import type { Result } from "axe-core";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { axeExceptions } from "./axe-exceptions.ts";
import { draw } from "./draw.ts";
import { examples } from "./examples.ts";

/** WCAG 2.2 AA, which takes in every version and level below it. */
const standard = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Each rule the page breaks, with where and how. */
async function problems(page: Page) {
  // Axe waits on timers, which the gallery stops.
  await page.clock.resume();
  const { violations } = await new AxeBuilder({ page })
    .withTags(standard)
    .analyze();
  return violations;
}

const described = ({ id, help, nodes }: Result) =>
  [
    `${id}: ${help}`,
    ...nodes.map(
      ({ target, failureSummary }) =>
        `${target.join(" ")}\n${failureSummary ?? ""}`,
    ),
  ].join("\n");

for (const id of examples) {
  test(id, async ({ mount, page }) => {
    // Measured as it ends up, not part of the way through fading in.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await draw(id, page, mount);
    const excused = axeExceptions[id] ?? {};
    const found = await problems(page);
    expect(
      found.filter((rule) => !(rule.id in excused)).map(described),
    ).toEqual([]);
    const needless = Object.keys(excused).filter(
      (rule) => !found.some(({ id }) => id === rule),
    );
    expect(needless, "Delete each from tests/axe-exceptions.ts").toEqual([]);
  });
}

test("every exception is for an example that’s there", () => {
  expect(
    Object.keys(axeExceptions).filter((id) => !examples.includes(id)),
  ).toEqual([]);
});

test("a button can be read with the pointer on it", async ({ mount, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await draw("button/Variants", page, mount);
  for (const button of await page.getByRole("button").all()) {
    await button.hover();
    expect((await problems(page)).map(described)).toEqual([]);
  }
});

test("text that’s too pale is a problem", async ({ mount, page }) => {
  await draw("button/Variants", page, mount);
  await page.addStyleTag({
    content:
      ":root, .dark { --critical-text: var(--critical-edge) !important }",
  });
  expect((await problems(page)).map(({ id }) => id)).toEqual([
    "color-contrast",
  ]);
});
