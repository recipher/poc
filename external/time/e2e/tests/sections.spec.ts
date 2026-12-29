import { timeUrl, users } from "../config.ts";
import { expect, test } from "../test.ts";

// Which sections each User has is FGA's answer from the suite's store,
// where `e2e/fga.ts` wrote the tuples the platform's drains would: the
// Time relations on `worker` follow from them (ADR 0071). sanne owns her
// Worker alone, whose Timesheet the seed makes Required, tom owns an
// Account, helen is in an HR team and owns a Worker whose Timesheet is
// Optional, and alice is an Administrator who owns a Worker too.

const cases = [
  {
    user: "sanne",
    lands: "/my-time-off",
    sections: ["My time off", "My timesheet"],
  },
  { user: "tom", lands: "/team", sections: [] },
  {
    user: "helen",
    lands: "/my-time-off",
    sections: ["My time off", "My timesheet", "Team"],
  },
  {
    user: "alice",
    lands: "/my-time-off",
    sections: ["My time off", "Team", "Policies", "Entitlements"],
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
      if (sections.length === 0) {
        await expect(strip).toHaveCount(0);
      } else {
        await expect(strip.getByRole("link")).toHaveText([...sections]);
        await expect(
          strip.getByRole("link", { name: sections[0] }),
        ).toHaveAttribute("aria-current", "page");
      }
    });
  });
}
