import { expect, test } from "@playwright/test";
import { viewportOf } from "./examples.ts";

test("actions with no room beside the title go under it, all in reach", async ({
  mount,
  page,
}) => {
  const id = "record-header/ManyActionsOnAPhone";
  await page.setViewportSize(viewportOf(id));
  await mount(id);
  const title = (await page.getByRole("heading").boundingBox())!;
  const room = viewportOf(id).width;
  for (const button of await page.getByRole("button").all()) {
    const { x, y, width } = (await button.boundingBox())!;
    expect(y).toBeGreaterThanOrEqual(title.y + title.height);
    expect(x + width).toBeLessThanOrEqual(room);
  }
});

test("one action stays beside the title", async ({ mount, page }) => {
  const id = "list-and-detail/RecordOnAPhone";
  await page.setViewportSize(viewportOf(id));
  await mount(id);
  const title = (await page
    .getByRole("heading", { name: "Chloe Martin" })
    .boundingBox())!;
  const edit = (await page
    .getByRole("button", { name: "Edit" })
    .boundingBox())!;
  expect(edit.y).toBeLessThan(title.y + title.height);
});
