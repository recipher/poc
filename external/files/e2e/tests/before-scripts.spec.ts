import type { Browser } from "@playwright/test";

import { filesUrl, type UserName } from "../config.ts";
import { expect, signIn, test } from "../test.ts";

/** A page whose scripts never load, as one sent in a hurry finds it. */
async function scriptlessPage(browser: Browser, user: UserName) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    javaScriptEnabled: false,
  });
  await signIn(context, user);
  const page = await context.newPage();
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  return { page, addresses };
}

for (const { what, user, path, button } of [
  {
    what: "asks for files",
    user: "olivia",
    path: "/requests/new",
    button: "Ask",
  },
  {
    what: "sends us files",
    user: "oliver",
    path: "/your-files/send",
    button: "Send",
  },
] as const) {
  test(`a title is never in an address when someone ${what} before the page's scripts load`, async ({
    browser,
  }) => {
    const { page, addresses } = await scriptlessPage(browser, user);
    await page.goto(`${filesUrl}${path}`);
    await page.getByLabel("Title").fill("Secretword");
    await page.getByRole("button", { name: button, exact: true }).click();

    expect(addresses.filter((url) => /secretword/i.test(url))).toEqual([]);
    await expect(page).toHaveURL(`${filesUrl}${path}`);
    await expect(
      page.getByText(
        "Nothing was saved, because the page was still loading. Go back and try again.",
      ),
    ).toBeVisible();
    expect(await page.content()).not.toMatch(/secretword/i);
  });
}
