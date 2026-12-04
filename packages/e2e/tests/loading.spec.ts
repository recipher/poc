import { urls } from "../playwright.config";
import { appIn, apps } from "./frames";
import { expect, test, user } from "./test";

const alice = user("alice");

test("switching Apps in the Shell ends the loading state once the App reports", async ({
  page,
}) => {
  await page.goto(`${urls.shell}/home`);
  await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);

  await apps(page).getByRole("link", { name: "Worker" }).click();

  await expect(page).toHaveURL(`${urls.shell}/worker`);
  // The Worker's first Location report, across origins, ends it: the
  // indicator goes and the frame shows.
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByTitle("Worker")).toBeVisible();
  // The User element is `hidden` in Shell mode, so it's read, not seen.
  await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
});
