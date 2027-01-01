import type { Locator } from "@playwright/test";

import { patternedWorker, timeUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// alice, the Administrator. Only looks: nothing is saved.
test("scrolls a Type's settings inside their dialog, and ends the dialog at its buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await open(page, `${timeUrl}/policies/GB`);
  await page
    .getByRole("table", { name: "United Kingdom Policy" })
    .getByRole("button", { name: /^Annual leave: / })
    .click();
  const dialog = page.getByRole("dialog");
  // Its lowest button, wrapped under Save.
  const lowest = dialog.getByRole("button", { name: /^Withdraw in / });
  await expect(lowest).toBeVisible();

  // Its opening zooms it, so it's measured once that's over.
  await expect(async () => {
    const below = await lowest.evaluate((button) => {
      const dialog = button.closest<HTMLElement>('[role="dialog"]')!;
      dialog.scrollTop = dialog.scrollHeight;
      return (
        dialog.getBoundingClientRect().bottom -
        button.getBoundingClientRect().bottom
      );
    });
    // Its padding, and no more.
    expect(below).toBeGreaterThan(0);
    expect(below).toBeLessThan(40);
  }).toPass({ timeout: 5000 });
});

/** Whether all of `dialog`'s `foot` shows in it and on the screen, with nothing scrolled to. */
const holds = (dialog: Locator, foot: Locator) =>
  expect(async () => {
    const [outer, inner] = [
      await dialog.boundingBox(),
      await foot.boundingBox(),
    ];
    expect(inner!.y).toBeGreaterThan(outer!.y);
    const bottom = inner!.y + inner!.height;
    expect(bottom).toBeLessThan(outer!.y + outer!.height);
    expect(bottom).toBeLessThan(dialog.page().viewportSize()!.height);
  }).toPass({ timeout: 5000 });

/** What's in `dialog` that its foot, or its edge, covers as it takes focus. */
const covered = (dialog: Locator) =>
  dialog.evaluate((it) => {
    const fields = it.querySelectorAll<HTMLElement>(
      "input:not([type=hidden], [aria-hidden=true]), button, [role=combobox]",
    );
    return [...fields]
      .filter((field) => {
        if ((field as HTMLInputElement).disabled || !field.checkVisibility()) {
          return false;
        }
        field.focus();
        const { left, top, width, height } = field.getBoundingClientRect();
        const at = document.elementFromPoint(
          left + width / 2,
          top + height - 2,
        );
        return !at || !(field.contains(at) || at.contains(field));
      })
      .map((field) => field.getAttribute("aria-label") ?? field.textContent);
  });

interface Long {
  name: string;
  path: string;
  /** The button that opens it. */
  opens: RegExp;
  /** Makes it longer, and wrong, where it can be. */
  act?: (dialog: Locator) => Promise<void>;
  /** Its buttons, where they aren't Cancel and Save. */
  foot?: RegExp;
}

const save = (dialog: Locator) =>
  dialog.getByRole("button", { name: "Save" }).click();
const pattern = `/team/${patternedWorker.id}/working-pattern`;

const long: Long[] = [
  // Its note says that saving copies the Default's.
  {
    name: "Protected days",
    path: "/policies/AT",
    opens: /^Annual leave’s Protected days: /,
  },
  {
    name: "Steps",
    path: "/policies/GB",
    opens: /^Annual leave’s Steps: /,
    act: async (dialog) => {
      for (let step = 0; step < 9; step += 1) {
        await dialog.getByRole("button", { name: "Add a Step" }).click();
      }
      await save(dialog);
    },
  },
  {
    name: "Cases",
    path: "/policies/FR",
    opens: /’s Cases: /,
    act: async (dialog) => {
      for (let added = 0; added < 4; added += 1) {
        await dialog.getByRole("button", { name: "Add a Case" }).click();
      }
      await save(dialog);
    },
  },
  {
    name: "a Type’s settings",
    path: "/policies/GB",
    opens: /^Annual leave: /,
    act: async (dialog) => {
      await dialog
        .getByRole("spinbutton", { name: /^Allowance/ })
        .first()
        .fill("-1");
      await save(dialog);
    },
  },
  {
    name: "a Working pattern",
    path: pattern,
    opens: /^Add a Working pattern/,
    act: async (dialog) => {
      await dialog.getByRole("radio", { name: "4 weeks" }).click();
    },
    foot: /^(Cancel|See what it does)/,
  },
  {
    name: "what a Working pattern does",
    path: pattern,
    opens: /^Add a Working pattern/,
    act: async (dialog) => {
      await dialog.getByLabel("Week 1, Thu").fill("");
      await dialog.getByRole("button", { name: "See what it does" }).click();
      await expect(dialog.getByRole("row").first()).toBeVisible();
    },
    foot: /^(Back|See what it does|Cancel|Save)$/,
  },
];

for (const [screen, viewport] of Object.entries({
  "a short laptop's": { width: 1280, height: 700 },
  "a phone's": { width: 390, height: 844 },
})) {
  for (const { name, path, opens, act, foot = /^(Cancel|Save)$/ } of long) {
    test(`keeps the buttons of ${name} in view on ${screen} screen, over no field in use`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await open(page, timeUrl + path);
      await page.getByRole("button", { name: opens }).first().click();
      const dialog = page.getByRole("dialog");
      const buttons = dialog.getByRole("button", { name: foot });
      const inView = async () => {
        for (const button of await buttons.all()) await holds(dialog, button);
      };

      await expect(buttons).toHaveCount(2);
      await inView();
      if (act) {
        await act(dialog);
        await expect(buttons).toHaveCount(2);
        await inView();
      }
      expect(await covered(dialog)).toEqual([]);
    });
  }
}
