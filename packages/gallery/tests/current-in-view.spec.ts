/** The strips of links that scroll to the current one, and move nothing else. */
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { viewportOf } from "./examples.ts";

const last = "Operations teams";

/** Draws an example again where it is, as a page redraws. */
async function redraw(page: Page, story: string) {
  await page.evaluate((id) => window.mount({ story: id }), story);
}

const scrolledBy = (strip: Locator) => strip.evaluate((nav) => nav.scrollLeft);

/**
 * How many whole pixels of a link are past its strip's edge. A strip can stop a
 * fraction of one short of its end.
 */
function cutOff(link: Locator) {
  return link.evaluate((element) => {
    const strip = element.closest("nav")!.getBoundingClientRect();
    const { left, right } = element.getBoundingClientRect();
    return Math.floor(Math.max(0, strip.left - left, right - strip.right));
  });
}

/** Keeps the web font from the page until told, as a slow connection does. */
async function holdFont(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.woff2", async (route) => {
    await held;
    await route.continue();
  });
  return {
    async arrive() {
      expect(await page.evaluate(() => document.fonts.status)).toBe("loading");
      release();
      await page.evaluate(() => document.fonts.ready);
    },
  };
}

for (const { id, first } of [
  { id: "tab-bar/LateOnAPhone", first: "Profile" },
  { id: "chrome/app-header/LateOnAPhone", first: "Legal entities" },
]) {
  test.describe(id, () => {
    test.beforeEach(({ page }) => page.setViewportSize(viewportOf(id)));

    test("opens with the current link wholly in view", async ({
      mount,
      page,
    }) => {
      await mount(id);
      const link = page.getByRole("link", { name: last });
      await expect(link).toHaveAttribute("aria-current", "page");
      await page.evaluate(() => document.fonts.ready);
      expect(await cutOff(link)).toBe(0);
      expect(await scrolledBy(page.getByRole("navigation"))).toBeGreaterThan(0);
    });

    test("brings a link into view when it becomes current, both ways", async ({
      mount,
      page,
    }) => {
      await mount(id);
      for (const name of [first, last]) {
        const link = page.getByRole("link", { name });
        expect(await cutOff(link)).toBeGreaterThan(0);
        // Not `click`, which scrolls to the link first.
        await link.dispatchEvent("click");
        await expect(link).toHaveAttribute("aria-current", "page");
        expect(await cutOff(link)).toBe(0);
      }
    });

    test("stays where the User scrolled it when redrawn", async ({
      mount,
      page,
    }) => {
      await mount(id);
      const strip = page.getByRole("navigation");
      await strip.evaluate((nav) => (nav.scrollLeft = 10));
      await redraw(page, id);
      expect(await scrolledBy(strip)).toBe(10);
    });

    test("leaves the strip still when the new current link is in view", async ({
      mount,
      page,
    }) => {
      await mount(id);
      const strip = page.getByRole("navigation");
      const before = await scrolledBy(strip);
      const link = page.getByRole("link").nth(-2);
      expect(await cutOff(link)).toBe(0);
      await link.dispatchEvent("click");
      await expect(link).toHaveAttribute("aria-current", "page");
      expect(await scrolledBy(strip)).toBe(before);
    });

    test("moves neither the page nor focus", async ({ mount, page }) => {
      await mount(id);
      // Room to scroll both ways, with the strip below what's in view.
      await page.addStyleTag({
        content: `
          body { padding-top: 1500px; }
          body::after { content: ""; display: block; width: 1500px; height: 1500px; }
        `,
      });
      await page.evaluate(() => {
        window.unmount();
        const button = document.createElement("button");
        document.body.prepend(button);
        button.focus();
        window.scrollTo(30, 40);
      });
      const at = () => page.evaluate(() => [window.scrollX, window.scrollY]);

      await expect(page.getByRole("navigation")).toHaveCount(0);
      await redraw(page, id);
      const strip = page.getByRole("navigation");
      expect(await scrolledBy(strip)).toBeGreaterThan(0);
      expect(await at()).toEqual([30, 40]);
      await expect(page.locator("button")).toBeFocused();

      await page.getByRole("link", { name: first }).dispatchEvent("click");
      await expect.poll(() => scrolledBy(strip)).toBe(0);
      expect(await at()).toEqual([30, 40]);
      await expect(page.locator("button")).toBeFocused();
    });

    test("shows the start of a link wider than the strip", async ({
      mount,
      page,
    }) => {
      await mount(id);
      await page.addStyleTag({ content: "nav { max-width: 60px; }" });
      const link = page.getByRole("link").nth(-2);
      await link.dispatchEvent("click");
      await expect(link).toHaveAttribute("aria-current", "page");
      const offset = await link.evaluate(
        (element) =>
          element.getBoundingClientRect().left -
          element.closest("nav")!.getBoundingClientRect().left,
      );
      expect(Math.abs(offset)).toBeLessThanOrEqual(1);
    });

    test("stays in view once a slow font arrives", async ({ mount, page }) => {
      const font = await holdFont(page);
      await mount(id);
      const link = page.getByRole("link", { name: last });
      expect(await cutOff(link)).toBe(0);
      await font.arrive();
      expect(await cutOff(link)).toBe(0);
    });

    test("stays where the User scrolled it when a slow font arrives", async ({
      mount,
      page,
    }) => {
      const font = await holdFont(page);
      await mount(id);
      const strip = page.getByRole("navigation");
      await strip.evaluate((nav) => (nav.scrollLeft = 10));
      await font.arrive();
      expect(await scrolledBy(strip)).toBe(10);
    });
  });
}
