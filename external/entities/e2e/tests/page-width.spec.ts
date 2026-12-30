import { entitiesUrl } from "../config.ts";
import { expect, open, sidewaysScroll, test } from "../test.ts";

// What only a browser lays out: on a tablet (768 px in Isolation), a Legal
// Entity's and a Payroll Provider's TabBar scroll within their own column
// instead of making the page scroll sideways.

const pages = [
  {
    name: "Legal entity",
    path: "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
  },
  {
    name: "Payroll provider",
    // Liffey Payroll Bureau: External in Ireland (abroad), so it has the full
    // set of tabs including Overseas basis.
    path: "/providers/01KJ4M8Z2B3W5Q6R7T8V9PP004",
  },
];

for (const { name, path } of pages) {
  test(`keeps a ${name}'s page within its width on a tablet and reaches its last tab by scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await open(page, `${entitiesUrl}${path}`);

    const tabs = page.getByRole("navigation", { name });
    await expect(tabs).toBeVisible();
    await expect.poll(() => sidewaysScroll(page)).toBe(0);
    expect(
      await tabs.evaluate((nav) => nav.scrollHeight - nav.clientHeight),
    ).toBe(0);

    const last = tabs.getByRole("link").last();
    await expect(last).not.toBeInViewport({ ratio: 0.99 });

    await tabs.hover();
    await page.mouse.wheel(1000, 0);

    await expect(last).toBeInViewport({ ratio: 0.99 });
    expect(await sidewaysScroll(page)).toBe(0);
  });
}
