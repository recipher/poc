import { urls } from "../playwright.config";
import { packages } from "../stub/config.ts";
import { appIn } from "./frames";
import { expect, test } from "./test";

// Each package has its own hostname, as on `qa`, so a request carries only
// its own package's cookies. On one shared host, every package's Session
// cookies went with every request, and real Auth0 Sessions soon passed the
// dev servers' 16 KB limit on headers (a 431).
test("each package's cookies go only to that package", async ({
  page,
  context,
}) => {
  for (const slug of [
    "home",
    "worker",
    "account",
    "access",
    "service",
    "inbox",
    "settings",
  ]) {
    await page.goto(`${urls.shell}/${slug}`);
    await expect(appIn(page).getByTestId("user")).not.toBeEmpty();
  }

  for (const name of packages) {
    const cookies = await context.cookies(urls[name]);
    expect(cookies.map((cookie) => cookie.name)).toContain(
      `poc_${name}_session.0`,
    );
    for (const cookie of cookies) {
      expect(cookie.name, `a cookie sent to ${name}`).toMatch(
        new RegExp(`^poc_${name}_`),
      );
    }
  }
});
