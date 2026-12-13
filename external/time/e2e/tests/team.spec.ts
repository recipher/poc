import {
  accountOwnerOf,
  archivedWorker,
  ownWorker,
  timeUrl,
  users,
} from "../config.ts";
import { expect, open, test } from "../test.ts";

// Whose time each User may manage is FGA's answer from the suite's store,
// where `e2e/fga.ts` wrote each User's tuples as Worker's and Account's
// drains would, filtering Time's Copy in `time_e2e`.

test.describe(`${users.tom.name}, an Account Owner`, () => {
  test.use({ user: "tom" });

  test("sees only his Account's Workers, under its name", async ({ page }) => {
    await open(page, `${timeUrl}/team`);

    const list = page.getByRole("region", { name: "Team" });
    // Brightside Homes' six, less the one Archived, and no one else.
    const group = list.getByRole("list", { name: accountOwnerOf.name });
    await expect(group.getByRole("link")).toHaveCount(
      accountOwnerOf.workers - 1,
    );
    await expect(list.getByRole("list")).toHaveCount(1);
    await expect(list.getByText("Page 1 of 1")).toBeVisible();
    // Sanne Visser is on Acme Construction, which isn't his.
    await expect(list.getByText(ownWorker.name)).toHaveCount(0);
  });

  test("searches and shows the Archived", async ({ page }) => {
    await open(page, `${timeUrl}/team`);

    const list = page.getByRole("region", { name: "Team" });
    await list
      .getByRole("searchbox", { name: "Search workers" })
      .fill("Electrician");
    await expect(page).toHaveURL(`${timeUrl}/team?q=Electrician`);
    await expect(list.getByText("Esther Maetala")).toHaveCount(0);

    await open(page, `${timeUrl}/team`);
    await list.getByRole("link", { name: "Show archived" }).click();
    await expect(page).toHaveURL(`${timeUrl}/team?archived`);
    await expect(list.getByText(archivedWorker.name)).toBeVisible();
  });

  test("keeps the list's search onto a Worker's page and back, narrow", async ({
    page,
  }) => {
    // Narrow, where a Worker's page shows alone.
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `${timeUrl}/team?q=Electrician`);

    await page.getByRole("link", { name: /Kenji Watanabe/ }).click();
    await expect(page).toHaveURL(
      `${timeUrl}/team/01KH2DJ200ANPDR339BN0RCDS5?q=Electrician`,
    );
    await expect(
      page.getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Team" })).toBeHidden();

    await page.getByRole("link", { name: "Back to Team" }).click();
    await expect(page).toHaveURL(`${timeUrl}/team?q=Electrician`);
    await expect(
      page.getByRole("searchbox", { name: "Search workers" }),
    ).toHaveValue("Electrician");
  });

  test("sees a Worker's header beside the list", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/team`);

    await page.getByRole("link", { name: /Kenji Watanabe/ }).click();
    const selected = page.getByRole("region", { name: "Selected worker" });
    await expect(
      selected.getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();
    await expect(selected.getByText("Electrician").first()).toBeVisible();
    await expect(selected.getByText("Active")).toBeVisible();
    await expect(selected.getByText(accountOwnerOf.name)).toBeVisible();
    await expect(selected.getByText("Pay group")).toHaveCount(0);
    // In Isolation there's no Shell to follow a link through.
    await expect(selected.getByText("Open in Worker")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(page.getByRole("region", { name: "Team" })).toBeVisible();
  });

  test("follows an old Worker link to Team", async ({ page }) => {
    await page.goto(`${timeUrl}/workers/01KH2DJ200ANPDR339BN0RCDS5`);

    await expect(page).toHaveURL(`${timeUrl}/team/01KH2DJ200ANPDR339BN0RCDS5`);
  });
});

test.describe(`${users.sanne.name}, a Worker`, () => {
  test.use({ user: "sanne" });

  test("follows an old link to her own page to My time", async ({ page }) => {
    await page.goto(`${timeUrl}/workers/${ownWorker.id}`);

    await expect(page).toHaveURL(`${timeUrl}/my-time`);
  });
});

test.describe(`${users.wendy.name}, a Workforce manager of a Worker Time doesn't hold`, () => {
  test.use({ user: "wendy" });

  test("sees an empty list", async ({ page }) => {
    await page.goto(`${timeUrl}/team`);

    await expect(
      page.getByRole("region", { name: "Team" }).getByText("No workers."),
    ).toBeVisible();
  });
});
