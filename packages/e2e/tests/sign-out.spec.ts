import type { BrowserContext, FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { clients, stubUrl } from "../stub/config.ts";
import { appIn, bridged, open } from "./frames";
import { abandonSignOut, expect, signInAtStub, test, user } from "./test";

const alice = user("alice");

/** Signs out through the User menu in the Shell's header. */
async function signOut(shell: Page | FrameLocator) {
  const menu = shell.getByRole("menu");
  await open(
    shell.locator("header").getByRole("button", { name: alice.name }),
    menu,
  );
  await menu.getByRole("menuitem", { name: "Sign out" }).click();
}

/** The stub's sign-in page, at the top of `page`. */
async function expectSignIn(page: Page) {
  await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
}

test.use({ viewport: { width: 1280, height: 800 } });

test("signing out from the Shell lands on the sign-in page", async ({
  page,
}) => {
  await page.goto(`${urls.shell}/home`);

  await signOut(page);

  await expectSignIn(page);
});

test("signing out from a Bridged Shell takes the whole window to the sign-in page", async ({
  page,
}) => {
  await page.goto(`${urls.home}/`);
  const { core } = bridged(page);

  await signOut(core);

  await expectSignIn(page);
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("after signing out, another App's page is signed out on its next request", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto(`${urls.worker}/`);
  await expect(bridged(other).app.getByTestId("user")).toHaveText(alice.name);

  await page.goto(`${urls.shell}/home`);
  await signOut(page);
  await expectSignIn(page);

  await other.reload();
  await expectSignIn(other);
});

test("after signing out, another page is signed out when it becomes visible again", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto(`${urls.shell}/account`);
  await expect(
    appIn(other).getByRole("heading", { level: 1, name: "Account" }),
  ).toBeVisible();

  await page.goto(`${urls.shell}/home`);
  await signOut(page);
  await expectSignIn(page);

  // Both pages count as visible in headless Chromium, so the other page is
  // told it's been looked at again. Retried until the page has hydrated.
  await expect(async () => {
    await other
      .evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
      .catch(() => {
        // Already navigating away.
      });
    await expect(other).toHaveURL((url) => url.href.startsWith(stubUrl), {
      timeout: 1000,
    });
  }).toPass();
  await expectSignIn(other);
});

test.describe("an abandoned sign-out", () => {
  /** Every sign-out at the stub the whole window goes to, by client. */
  function topLevelSignOuts(page: Page) {
    const signOuts: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (
        request.frame() === page.mainFrame() &&
        url.origin + url.pathname === `${stubUrl}/oidc/logout`
      ) {
        signOuts.push(url.searchParams.get("client_id") ?? "");
      }
    });
    return signOuts;
  }

  /** Not signed in: neither the Shell nor an App lets the User in. */
  async function expectSignedOut(page: Page, context: BrowserContext) {
    const shell = (await context.cookies(urls.shell)).filter((cookie) =>
      cookie.name.startsWith("poc_shell_session"),
    );
    expect(shell).toEqual([]);
    // An App whose cookie the sign-out left behind clears it on its next
    // request, and signs in again.
    await page.goto(`${urls.worker}/`);
    await expectSignIn(page);
  }

  /**
   * Reloads the innermost frame on `origin` on its own, as its own navigation
   * would, so it signs in silently.
   */
  async function reloadFrame(page: Page, origin: string) {
    const frame = page
      .frames()
      .filter(
        (frame) => frame !== page.mainFrame() && frame.url().startsWith(origin),
      )
      .at(-1);
    if (!frame) throw new Error(`no frame on ${origin}`);
    await frame.goto(frame.url()).catch(() => {
      // The whole window leaves before the frame has loaded.
    });
  }

  test("is finished by the next top-level sign-in, which lands on the sign-in page", async ({
    page,
    context,
  }) => {
    const sid = await signInAtStub(context, "alice");
    await abandonSignOut(context, sid);
    const signOuts = topLevelSignOuts(page);

    await page.goto(`${urls.shell}/home`);

    await expectSignIn(page);
    expect(signOuts).toEqual([clients.shell.clientId]);
    await expectSignedOut(page, context);
  });

  test("is finished by a framed App's next sign-in, through the Shell", async ({
    page,
    context,
  }) => {
    const sid = await signInAtStub(context, "alice");
    await page.goto(`${urls.shell}/worker`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    await abandonSignOut(context, sid);
    const signOuts = topLevelSignOuts(page);

    await reloadFrame(page, urls.worker);

    await expectSignIn(page);
    expect(signOuts).toEqual([clients.shell.clientId]);
    await expectSignedOut(page, context);
  });

  test("is finished by Access's next top-level sign-in, at the Shell's sign-out", async ({
    page,
    context,
  }) => {
    const sid = await signInAtStub(context, "alice");
    await abandonSignOut(context, sid);
    const signOuts = topLevelSignOuts(page);

    await page.goto(`${urls.access}/`);

    await expectSignIn(page);
    expect(signOuts).toEqual([clients.shell.clientId]);
    expect(
      (await context.cookies(urls.access)).filter((cookie) =>
        cookie.name.startsWith("poc_access_session"),
      ),
    ).toEqual([]);
    await expectSignedOut(page, context);
  });

  test("is finished by framed Access's next sign-in, through the Shell", async ({
    page,
    context,
  }) => {
    const sid = await signInAtStub(context, "alice");
    await page.goto(`${urls.shell}/access`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    await abandonSignOut(context, sid);
    const signOuts = topLevelSignOuts(page);

    await reloadFrame(page, urls.access);

    await expectSignIn(page);
    expect(signOuts).toEqual([clients.shell.clientId]);
    await expectSignedOut(page, context);
  });

  test("is finished by a framed App's next sign-in, through a Bridge", async ({
    page,
    context,
  }) => {
    const sid = await signInAtStub(context, "alice");
    await page.goto(`${urls.worker}/`);
    await expect(bridged(page).app.getByTestId("user")).toHaveText(alice.name);
    await abandonSignOut(context, sid);
    const signOuts = topLevelSignOuts(page);

    await reloadFrame(page, urls.worker);

    await expectSignIn(page);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(signOuts).toEqual([clients.shell.clientId]);
    await expectSignedOut(page, context);
  });

  test("is finished by a Bridged Shell's next sign-in, through the Bridge", async ({
    page,
    context,
  }) => {
    const sid = await signInAtStub(context, "alice");
    await page.goto(`${urls.worker}/`);
    await expect(bridged(page).app.getByTestId("user")).toHaveText(alice.name);
    await abandonSignOut(context, sid);
    const signOuts = topLevelSignOuts(page);

    await reloadFrame(page, urls.shell);

    await expectSignIn(page);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(signOuts).toEqual([clients.shell.clientId]);
    await expectSignedOut(page, context);
  });
});
