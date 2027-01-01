import { expect, test } from "@playwright/test";

test("a field of a list keeps its empty line, for an error to be announced in", async ({
  mount,
  page,
}) => {
  await mount("form-field/LinesOfAList");
  const line = page.locator("#step-2-help");
  await expect(line).toBeEmpty();
  // What isn't displayed isn't a live region until it is, when it's too late.
  await expect(line).not.toHaveCSS("display", "none");
});
