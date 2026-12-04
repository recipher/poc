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

test("switching to Access, the Next.js App, ends the loading state once it reports", async ({
  page,
}) => {
  await page.goto(`${urls.shell}/home`);
  await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);

  await apps(page).getByRole("link", { name: "Access" }).click();

  // Access's `/` redirects to its list of Users.
  await expect(page).toHaveURL(`${urls.shell}/access/users`);
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByTitle("Access")).toBeVisible();
  await expect(
    appIn(page).getByRole("heading", { name: "Users" }),
  ).toBeVisible();
  // Only Access's first Location report sets the Shell's title.
  await expect(page).toHaveTitle("Users");
});
