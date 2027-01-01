import type { BrowserContext, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { clients, type Package, stubUrl } from "../stub/config.ts";
import { appIn, bridged } from "./frames";
import { expect, signInAtStub, test, user } from "./test";
import { seededWorker } from "./workers";

const workerPage = `/workers/${seededWorker.id}?tab=jobs`;

function topLevelSignIns(page: Page) {
  const signIns: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      request.frame() === page.mainFrame() &&
      url.href.startsWith(`${stubUrl}/authorize`)
    ) {
      signIns.push(url.searchParams.get("client_id") ?? "");
    }
  });
  return signIns;
}

function asClientOf(name: Package) {
  return clients[name].clientId;
}

/** Forgets the Worker's Session (and its loop guard), as when it lapses. */
async function dropWorkerSession(
  context: BrowserContext,
  { guard = true } = {},
) {
  await context.clearCookies({
    name: guard ? /^poc_worker_/ : /^poc_worker_session/,
  });
}

/**
 * Refuses the Worker's pages their Nudges, so that they don't revalidate by
 * themselves: on connecting more than 2 s after the page loaded, or on a
 * parallel test's write. With the Session gone, a revalidation reloads the
 * page the frame is on, to sign in, which can replace the navigation under
 * test.
 */
async function withoutNudges(page: Page) {
  await page.route(`${urls.worker}/nudges/token`, (route) =>
    route.fulfill({ status: 403 }),
  );
}

test.describe("when a framed silent sign-in is refused", () => {
  test.use({ requireConsent: true });

  test("a framed App signs in at the top level as itself, back to the Shell URL", async ({
    page,
  }) => {
    const signIns = topLevelSignIns(page);
    const shellUrl = `${urls.shell}/worker${workerPage}`;
    await page.goto(shellUrl);

    await expect(
      appIn(page).getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
    await expect(appIn(page).getByTestId("user")).toHaveText(
      user("alice").name,
    );
    await expect(page).toHaveURL(shellUrl);
    expect(signIns).toEqual([asClientOf("shell"), asClientOf("worker")]);
  });

  test("framed Access signs in at the top level as itself, back to the Shell URL", async ({
    page,
  }) => {
    const signIns = topLevelSignIns(page);
    const shellUrl = `${urls.shell}/access/users/bob`;
    await page.goto(shellUrl);

    await expect(appIn(page).getByTestId("user")).toHaveText(
      user("alice").name,
    );
    await expect(page).toHaveURL(shellUrl);
    expect(signIns).toEqual([asClientOf("shell"), asClientOf("access")]);
  });

  test("Access's loop guard offers a Sign in button instead of going round again", async ({
    page,
    context,
  }) => {
    const shellUrl = `${urls.shell}/access/users/bob`;
    await page.goto(shellUrl);
    await expect(appIn(page).getByTestId("user")).toHaveText(
      user("alice").name,
    );

    // Straight after its top-level sign-in, Access's frame is refused again:
    // a new stub session, and Access's Session gone.
    await signInAtStub(context, "alice", { requireConsent: true });
    await context.clearCookies({ name: /^poc_access_session/ });
    const signIns = topLevelSignIns(page);
    await page.reload();

    const button = appIn(page).getByRole("button", { name: "Sign in" });
    await expect(button).toBeVisible();
    await expect(page).toHaveURL(shellUrl);
    expect(signIns).toEqual([]);

    await button.click();
    await expect(appIn(page).getByTestId("user")).toHaveText(
      user("alice").name,
    );
    await expect(page).toHaveURL(shellUrl);
    expect(signIns).toEqual([asClientOf("access")]);
  });

  test("a Bridged Shell signs in at the top level as the Shell, back to the Own URL", async ({
    page,
  }) => {
    const signIns = topLevelSignIns(page);
    const ownUrl = `${urls.worker}${workerPage}`;
    await page.goto(ownUrl);

    const { core, app } = bridged(page);
    await expect(
      app.getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
    await expect(core.locator("header")).toContainText(user("alice").name);
    await expect(page).toHaveURL(ownUrl);
    expect(signIns).toEqual([asClientOf("worker"), asClientOf("shell")]);
  });

  test("the loop guard offers a Sign in button instead of going round again", async ({
    page,
    context,
  }) => {
    const shellUrl = `${urls.shell}/worker${workerPage}`;
    await page.goto(shellUrl);
    await expect(
      appIn(page).getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();

    // Straight after its top-level sign-in, the Worker's frame is refused
    // again: a new stub session, and the Worker's Session gone.
    await signInAtStub(context, "alice", { requireConsent: true });
    await dropWorkerSession(context, { guard: false });
    const signIns = topLevelSignIns(page);
    await page.reload();

    const button = appIn(page).getByRole("button", { name: "Sign in" });
    await expect(button).toBeVisible();
    await expect(page).toHaveURL(shellUrl);
    expect(signIns).toEqual([]);

    await button.click();
    await expect(
      appIn(page).getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
    await expect(page).toHaveURL(shellUrl);
    expect(signIns).toEqual([asClientOf("worker")]);
  });
});

test("an App in a Bridge whose silent sign-in is refused signs in at the top level, back to the Own URL", async ({
  page,
  context,
}) => {
  await withoutNudges(page);
  await page.goto(`${urls.worker}/`);
  const { core, app } = bridged(page);
  await expect(
    app.getByRole("heading", { level: 1, name: "Worker" }),
  ).toBeVisible();

  // The Worker's Session lapses, and the stub now refuses it silently.
  await signInAtStub(context, "alice", { requireConsent: true });
  await dropWorkerSession(context);
  const signIns = topLevelSignIns(page);
  await core.locator("iframe").evaluate((frame: HTMLIFrameElement, url) => {
    frame.contentWindow!.location.replace(url);
  }, `${urls.worker}${workerPage}`);

  await expect(page).toHaveURL(`${urls.worker}${workerPage}`);
  await expect(
    bridged(page).app.getByRole("heading", { name: seededWorker.name }),
  ).toBeVisible();
  expect(signIns).toEqual([asClientOf("worker")]);
});

test("a framed App whose Session lapsed signs in silently on its next navigation", async ({
  page,
  context,
}) => {
  await withoutNudges(page);
  await page.goto(`${urls.shell}/worker`);
  const app = appIn(page);
  await expect(
    app.getByRole("heading", { level: 1, name: "Worker" }),
  ).toBeVisible();

  await dropWorkerSession(context);
  const silent = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.origin === urls.worker &&
      url.pathname === "/auth/login" &&
      url.searchParams.get("prompt") === "none"
    );
  });
  await app.getByRole("link", { name: seededWorker.name }).click();

  await silent;
  await expect(
    app.getByRole("heading", { name: seededWorker.name }),
  ).toBeVisible();
  await expect(page).toHaveURL(
    `${urls.shell}/worker/workers/${seededWorker.id}`,
  );
});
