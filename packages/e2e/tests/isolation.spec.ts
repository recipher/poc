import type { Page, Response } from "@playwright/test";

import {
  isolatedAccessUrl,
  isolatedServiceUrl,
  isolatedWorkerUrl as worker,
  urls,
} from "../playwright.config";
import { clients, stubUrl } from "../stub/config.ts";
import { apps, appIn, frameUrl, open } from "./frames";
import { expect, isSignedOut, signInAtStub, test, user } from "./test";
import { seededWorker } from "./workers";

const alice = user("alice");
const large = { width: 1280, height: 800 };
const small = { width: 390, height: 844 };

/**
 * The Apps the suite runs in Isolation: the Worker and Service, React Router
 * Apps, and Access, a Next.js App (ADR 0008). Each with its Isolated URL, where its `/`
 * lands and the heading it shows there, a deeper page and its heading, and
 * its client at the stub.
 */
const isolatedApps = [
  {
    name: "Worker",
    url: worker,
    home: "/",
    heading: "Worker",
    deeper: {
      path: `/workers/${seededWorker.id}?tab=jobs`,
      heading: seededWorker.name,
    },
    client: clients.worker,
  },
  {
    name: "Access",
    url: isolatedAccessUrl,
    home: "/",
    heading: "Access",
    deeper: { path: "/users/bob?q=okafor", heading: "Bob Okafor" },
    client: clients.access,
  },
  {
    name: "Service",
    url: isolatedServiceUrl,
    home: "/",
    // The Trails are Service's default page.
    heading: "Service",
    deeper: { path: "/trails", heading: "Service" },
    client: clients.service,
  },
] as const;

const appNames = [
  "Home",
  "Worker",
  "Time",
  "Account",
  "Files",
  "Holidays",
  "Legal Entities",
  "Track",
  "Access",
  "Service",
];

/**
 * Every response from an Isolated App's server itself: its pages, its
 * sign-in's `/auth/*`, and the Worker's data requests. Not the dev server's
 * modules and assets, which no middleware or proxy sees.
 */
function served(page: Page, origin: string) {
  const responses: Response[] = [];
  page.on("response", (response) => {
    const type = response.request().resourceType();
    if (
      response.url().startsWith(origin) &&
      (type === "document" || response.url().includes(".data"))
    ) {
      responses.push(response);
    }
  });
  return responses;
}

/** Every URL the whole window asks for, from now on. */
function topLevelRequests(page: Page) {
  const requests: URL[] = [];
  page.on("request", (request) => {
    if (request.frame() === page.mainFrame()) {
      requests.push(new URL(request.url()));
    }
  });
  return requests;
}

for (const app of isolatedApps) {
  test.describe(`${app.name} in Isolation`, () => {
    test("shows its page itself, inside the navigation and header, not a Bridge", async ({
      page,
    }) => {
      await page.setViewportSize(large);
      await page.goto(`${app.url}${app.home}`);

      await expect(
        page.getByRole("heading", { name: app.heading }),
      ).toBeVisible();
      await expect(apps(page)).toBeVisible();
      await expect(
        page.locator("header").getByRole("button", { name: alice.name }),
      ).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(page).toHaveURL(`${app.url}${app.home}`);
    });

    test("signs in when opened at the localhost its dev server prints, at its own URL", async ({
      page,
    }) => {
      const { path, heading } = app.deeper;
      await page.goto(`http://localhost:${new URL(app.url).port}${path}`);

      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await expect(page).toHaveURL(`${app.url}${path}`);
    });

    test("marks its own entry current, leading to its `/`, and the other Apps' inert", async ({
      page,
    }) => {
      await page.setViewportSize(large);
      await page.goto(`${app.url}${app.deeper.path}`);
      const nav = apps(page);

      const own = nav.getByRole("link", { name: app.name });
      await expect(own).toHaveAttribute("aria-current", "page");
      await expect(own).toHaveAttribute("href", "/");

      for (const name of appNames.filter((name) => name !== app.name)) {
        const entry = nav.getByRole("link", { name });
        await expect(entry).toHaveAttribute("aria-disabled", "true");
        await expect(entry).not.toHaveAttribute("href");
        await expect(entry).not.toHaveAttribute("aria-current");
      }

      await own.click();
      await expect(page).toHaveURL(`${app.url}${app.home}`);
    });

    test("records no Page views: it has no Shell to record them", async ({
      page,
    }) => {
      const sent: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.endsWith("/page-views")) {
          sent.push(request.url());
        }
      });
      await page.goto(`${app.url}${app.home}`);
      await expect(
        page.getByRole("heading", { name: app.heading }),
      ).toBeVisible();
      await page.goto(`${app.url}${app.deeper.path}`);
      await expect(
        page.getByRole("heading", { name: app.deeper.heading }),
      ).toBeVisible();
      // Leaving is when the Shell would send what's waiting.
      await page.goto("about:blank");

      expect(sent).toEqual([]);
    });

    test("shows a missing page inside the navigation and header", async ({
      page,
    }) => {
      await page.setViewportSize(large);
      // Signed in first, so the response is the page's, not sign-in's.
      await page.goto(`${app.url}${app.home}`);
      const response = await page.goto(`${app.url}/nope`);

      expect(response?.status()).toBe(404);
      await expect(page.getByText("Not found", { exact: true })).toBeVisible();
      await expect(apps(page)).toBeVisible();
      await expect(
        page.locator("header").getByRole("button", { name: alice.name }),
      ).toBeVisible();
    });

    test("lets nothing frame any of its pages, sign-in's included", async ({
      page,
    }) => {
      const responses = served(page, app.url);

      // Signs in on the way: the page, `/auth/login` and `/auth/callback`.
      await page.goto(`${app.url}${app.home}`);
      await expect(
        page.getByRole("heading", { name: app.heading }),
      ).toBeVisible();
      await page.goto(`${app.url}/nope`);

      const paths = responses.map(
        (response) => new URL(response.url()).pathname,
      );
      expect(paths).toEqual(
        expect.arrayContaining([
          app.home,
          "/auth/login",
          "/auth/callback",
          "/nope",
        ]),
      );
      for (const response of responses) {
        expect(
          response.headers()["content-security-policy"],
          response.url(),
        ).toBe("frame-ancestors 'none'");
      }
    });

    test("signs out itself, ending the Session for every package, and lands at its own sign-in", async ({
      page,
      context,
    }) => {
      await page.setViewportSize(large);
      const sid = await signInAtStub(context, "alice");
      // Another package signed in to the same Session.
      const other = await context.newPage();
      await other.goto(`${urls.shell}/home`);
      await expect(appIn(other).getByTestId("user")).toHaveText(alice.name);
      await page.goto(`${app.url}${app.home}`);
      await expect(
        page.getByRole("heading", { name: app.heading }),
      ).toBeVisible();
      const visited = topLevelRequests(page);

      const menu = page.getByRole("menu");
      await open(
        page.locator("header").getByRole("button", { name: alice.name }),
        menu,
      );
      await menu.getByRole("menuitem", { name: "Sign out" }).click();

      // At the stub's sign-in, for the App's own sign-in.
      await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
      await expect(
        page.getByRole("heading", { name: "Sign in as…" }),
      ).toBeVisible();
      expect(await isSignedOut(context, sid)).toBe(true);
      const logout = visited.find(
        (url) => url.origin + url.pathname === `${stubUrl}/oidc/logout`,
      );
      expect(logout?.searchParams.get("client_id")).toBe(app.client.clientId);
      expect(logout?.searchParams.get("post_logout_redirect_uri")).toBe(
        `${app.url}/`,
      );
      const authorize = visited.find(
        (url) => url.origin + url.pathname === `${stubUrl}/authorize`,
      );
      expect(authorize?.searchParams.get("redirect_uri")).toBe(
        `${app.url}/auth/callback`,
      );

      // The Shell's own cookie is ended by the record, not by the stub.
      await other.reload();
      await expect(other).toHaveURL((url) => url.href.startsWith(stubUrl));
    });

    test("refuses to be framed, even by the Shell", async ({ page }) => {
      // Signed in at the top level first, so the frame asks for the page
      // itself.
      await page.goto(`${app.url}${app.home}`);
      await expect(
        page.getByRole("heading", { name: app.heading }),
      ).toBeVisible();
      await page.route(`${urls.shell}/elsewhere`, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<iframe src="${app.url}/"></iframe>`,
        }),
      );

      await page.goto(`${urls.shell}/elsewhere`);

      await expect.poll(() => frameUrl(page, app.url)).toBeUndefined();
    });
  });
}

test.describe("the Worker in Isolation", () => {
  test("shows the User's email and Sign out in the User menu", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${worker}/`);
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );

    await expect(menu.getByText(alice.email)).toBeVisible();
    await expect(
      menu.getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
  });

  test("shows the User's name, email and Sign out in the sheet on a small screen", async ({
    page,
  }) => {
    await page.setViewportSize(small);
    await page.goto(`${worker}/`);
    const sheet = page.getByRole("dialog");

    await open(
      page
        .locator("header")
        .getByRole("button", { name: `Account: ${alice.name}` }),
      sheet,
    );

    await expect(
      sheet.getByRole("heading", { name: alice.name }),
    ).toBeVisible();
    await expect(sheet.getByText(alice.email)).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("lets nothing frame its data requests", async ({ page }) => {
    const responses = served(page, worker);

    await page.goto(`${worker}/`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    // A data request, once the page has hydrated and navigates client-side.
    await page.waitForLoadState("networkidle");
    await page.getByRole("link", { name: seededWorker.name }).click();
    await expect(
      page.getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();

    const data = responses.filter((response) =>
      new URL(response.url()).pathname.endsWith(".data"),
    );
    expect(data.length).toBeGreaterThan(0);
    for (const response of data) {
      expect(
        response.headers()["content-security-policy"],
        response.url(),
      ).toBe("frame-ancestors 'none'");
    }
  });
});
