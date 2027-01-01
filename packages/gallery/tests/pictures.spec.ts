import { globSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { draw } from "./draw.ts";
import { examples } from "./examples.ts";

/** An example's picture, before the theme and `.png` are added to its name. */
function picture(id: string) {
  return `${id}.png`.split("/");
}

for (const id of examples) {
  test(id, async ({ mount, page }) => {
    await draw(id, page, mount);
    await expect(page).toHaveScreenshot(picture(id), { fullPage: true });
  });
}

test("red turning to orange changes a picture", async ({ mount, page }) => {
  await draw("button/Variants", page, mount);
  await page.addStyleTag({
    content: `
      :root {
        --critical-text: oklch(0.48 0.15 55) !important;
        --critical-fill: oklch(0.955 0.025 65) !important;
      }
      .dark {
        --critical-text: oklch(0.84 0.09 65) !important;
        --critical-fill: oklch(0.29 0.085 55) !important;
      }
    `,
  });
  await expect(page).not.toHaveScreenshot(picture("button/Variants"), {
    fullPage: true,
  });
});

test("every picture belongs to an example", () => {
  const { project, config } = test.info();
  const folder = join(import.meta.dirname, "../pictures");
  const expected = examples.map((id) => `${id}-${project.name}.png`);
  const strays = globSync(`**/*-${project.name}.png`, { cwd: folder }).filter(
    (file) => !expected.includes(file),
  );
  if (config.updateSnapshots === "none") expect(strays).toEqual([]);
  else for (const file of strays) rmSync(join(folder, file));
});
