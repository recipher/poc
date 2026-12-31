import {
  announced,
  seededPayRun,
  stubUrl,
  trackUrl,
  users,
} from "../config.ts";
import { expect, open, test } from "../test.ts";

test("an Administrator, as FGA says, signs in and lands on Pay runs", async ({
  page,
}) => {
  await page.goto(trackUrl);

  // `/` opens at Pay runs, every role's landing page.
  await expect(page).toHaveURL(`${trackUrl}/pay-runs`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Track" }),
  ).toBeVisible();
  const strip = page.getByRole("navigation", { name: "Sections" });
  await expect(strip.getByRole("link")).toHaveText(["Pay runs", "Pay groups"]);
  const views = page.getByRole("group", { name: "Show pay runs as" });
  await expect(views.getByRole("link", { name: "Progress" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The suite's Pay runs: `seededPayRun`, which only an Administrator
  // sees, and Acme Construction's, too far ahead for Progress to show.
  await views.getByRole("link", { name: "List" }).click();
  await expect(
    page.getByRole("link", { name: new RegExp(seededPayRun.payGroupName) }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: new RegExp(announced.payGroup.name) }),
  ).toBeVisible();
  // In Isolation, Track draws the header itself, with the User's name, and
  // the sidebar, with Track right after Legal Entities.
  await expect(page.getByText(users.alice.name)).toBeVisible();
  const sidebar = page.getByRole("navigation", { name: "Apps" });
  await expect(sidebar.getByRole("link", { name: "Track" })).toBeVisible();
});

test("an Administrator signs out, back to the stub's sign-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${trackUrl}/pay-runs`);

  const menu = page.getByRole("menu");
  await expect(async () => {
    await page
      .locator("header")
      .getByRole("button", { name: users.alice.name })
      .click();
    await expect(menu).toBeVisible({ timeout: 1000 });
  }).toPass();
  await menu.getByRole("menuitem", { name: "Sign out" }).click();

  // Signed out of the stub too: Track's own `/` asks to sign in again.
  await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
});

test.describe("a Payroll manager, who views Entities", () => {
  test.use({ user: "paula" });

  test("sees Track's Pay runs too, their Account's", async ({ page }) => {
    await page.goto(`${trackUrl}/pay-runs?view=active`);

    // Her Account's Pay run, but not the suite's other one, whose Legal
    // Entity Track doesn't hold, so only an Administrator sees it.
    await expect(
      page.getByRole("link", { name: new RegExp(announced.payGroup.name) }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: new RegExp(seededPayRun.payGroupName) }),
    ).toHaveCount(0);
  });
});

test.describe("a Worker, who views neither Entities nor Track", () => {
  test.use({ user: "will" });

  test("is refused", async ({ page }) => {
    await page.goto(`${trackUrl}/pay-runs`);

    await expect(
      page.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      page.getByText("You don’t have access to this in Track."),
    ).toBeVisible();
    await expect(page.getByText("No pay runs to track yet.")).toHaveCount(0);
  });
});
