import { timeUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// What only a browser lays out: a Policy's page and a Type's dialog on a
// phone, as alice, the Administrator. It reads the seed's South Korea and
// saves nothing.

for (const width of [390, 320]) {
  test(`opens on a Policy's own cells, whole beside the pinned column, ${width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, `${timeUrl}/policies/KR`);
    const grid = page.getByRole("table", { name: "South Korea Policy" });
    const own = grid.getByRole("columnheader", { name: /^South Korea/ });
    await expect(own).toBeVisible();
    // Opened on it, with nothing scrolled by hand.
    await expect(own).toBeInViewport({ ratio: 1 });

    const pinned = await grid
      .getByRole("columnheader", { name: "Setting" })
      .boundingBox();
    const column = await own.boundingBox();
    expect(column!.x).toBeGreaterThanOrEqual(pinned!.x + pinned!.width - 1);
    // Nor a sliver of the column before it.
    expect(column!.x).toBeLessThanOrEqual(pinned!.x + pinned!.width + 1);
  });
}

test("goes from the list to a Policy and back to the list as it was, on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `${timeUrl}/policies`);
  const list = page.getByRole("region", { name: "Policies" });
  await list.getByRole("searchbox", { name: "Search Policies" }).fill("korea");
  await expect(list.getByText("1 to 1 of 1")).toBeVisible();
  await list.getByRole("link", { name: /^South Korea/ }).click();
  await expect(page).toHaveURL(`${timeUrl}/policies/KR?q=korea`);
  await expect(list).toBeHidden();

  await page.getByRole("link", { name: "Back to Policies" }).click();
  await expect(page).toHaveURL(`${timeUrl}/policies?q=korea`);
  await expect(list.getByText("1 to 1 of 1")).toBeVisible();
});

for (const width of [1280, 390, 320]) {
  test(`shows the whole of what a Waiting period does, ${width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, `${timeUrl}/policies/KR`);
    await page
      .getByRole("table", { name: "South Korea Policy" })
      .getByRole("button", { name: /^Annual leave: / })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Waiting period" }).click();
    await page.getByRole("option", { name: "In months" }).click();
    const during = dialog.getByRole("combobox", {
      name: "During the Waiting period",
    });
    await during.click();
    await page.getByRole("option", { name: /^Earned from/ }).click();
    await expect(during).toContainText("credited once it’s over");

    const clipped = (element: HTMLElement | SVGElement) =>
      element.scrollWidth > element.clientWidth ||
      element.scrollHeight > element.clientHeight;
    expect(
      await during.locator("[data-slot=select-value]").evaluate(clipped),
    ).toBe(false);
    const [box, inside] = [
      await during.boundingBox(),
      await dialog.boundingBox(),
    ];
    expect(box!.x + box!.width).toBeLessThan(inside!.x + inside!.width);
    expect(
      await dialog.evaluate((form) => form.scrollWidth - form.clientWidth),
    ).toBe(0);
  });
}
