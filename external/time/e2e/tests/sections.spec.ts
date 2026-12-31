import { timeUrl, users } from "../config.ts";
import { expect, test } from "../test.ts";

// Which sections each User has is FGA's answer from the suite's store,
// where `e2e/fga.ts` wrote the tuples the platform's drains would: the
// Time relations on `worker` follow from them (ADR 0071). sanne owns her
// Worker alone, whose Timesheet the seed makes Required, tom owns an
// Account, whose Approval workflow he sees too, helen is in an HR team and owns a Worker whose Timesheet is
// Optional, and alice is an Administrator who owns a Worker too.

const cases = [
  {
    user: "sanne",
    lands: "/my-time-off",
    sections: ["My time off", "My timesheet"],
  },
  { user: "tom", lands: "/team", sections: ["Team", "Approvals"] },
  {
    user: "helen",
    lands: "/my-time-off",
    sections: ["My time off", "My timesheet", "Team"],
  },
  {
    user: "alice",
    lands: "/my-time-off",
    sections: ["My time off", "Team", "Policies", "Entitlements", "Approvals"],
  },
] as const;

for (const { user, lands, sections } of cases) {
  test.describe(users[user].name, () => {
    test.use({ user });

    test(`lands on ${lands}, its App header headed Time`, async ({ page }) => {
      await page.goto(timeUrl);

      await expect(page).toHaveURL(`${timeUrl}${lands}`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Time" }),
      ).toBeVisible();
      const strip = page.getByRole("navigation", { name: "Sections" });
      await expect(strip.getByRole("link")).toHaveText([...sections]);
      await expect(
        strip.getByRole("link", { name: sections[0] }),
      ).toHaveAttribute("aria-current", "page");
    });
  });
}

test.describe("Approvals", () => {
  test.use({ user: "tom" });

  // The suite's own FGA answers who holds each role: hana is Brightside
  // Homes' HR manager, tom its Owner, and nobody a Workforce manager.
  test("opens at an Account Owner’s one Account, on the default", async ({
    page,
  }) => {
    await page.goto(`${timeUrl}/approvals`);

    await expect(
      page.getByRole("heading", { name: "Who approves requests" }),
    ).toBeVisible();
    await expect(
      page.getByText("Brightside Homes follows the default"),
    ).toBeVisible();
    await expect(
      page
        .getByRole("list", { name: "Approval steps" })
        .getByText(
          "Whether the HR team can decide it depends on the Worker’s Country.",
        ),
    ).toBeVisible();
  });
});

test.describe("Approvals of every Account", () => {
  test.use({ user: "alice" });

  test("lets an Administrator choose one", async ({ page }) => {
    await page.goto(`${timeUrl}/approvals`);

    const accounts = page.getByRole("navigation", { name: "Accounts" });
    await accounts.getByRole("link", { name: /Dunmore Estates/ }).click();

    await expect(
      page.getByText("Dunmore Estates follows the default"),
    ).toBeVisible();
  });
});
