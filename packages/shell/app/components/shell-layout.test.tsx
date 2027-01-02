import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppSlug, UnmigratedSlug, VisibleApps } from "@poc/chrome/apps";
import type { ImpersonationState } from "@poc/chrome/components/app-layout";
import type { Planned } from "@poc/chrome/planned-maintenance";

import { ShellLayout } from "./shell-layout";

// Stand-in Unmigrated Applications, to cover one that isn't gated and one
// that is: Payroll as if it weren't gated, and Pensions.
vi.mock("@poc/chrome/apps", async (importOriginal) => {
  const { BanknotesIcon, BuildingLibraryIcon } =
    await import("@heroicons/react/20/solid");
  return {
    ...(await importOriginal<typeof import("@poc/chrome/apps")>()),
    unmigratedApplications: [
      {
        slug: "payroll",
        label: "Payroll",
        icon: BanknotesIcon,
        after: "account",
      },
      {
        slug: "pensions",
        label: "Pensions",
        icon: BuildingLibraryIcon,
        gated: true,
        after: "worker",
      },
    ],
  };
});

const payrollHref = "https://payroll.example/home";
const pensionsHref = "https://pensions.example/";
// The stand-in's slug, which `UnmigratedSlug` doesn't know.
const pensions = "pensions" as UnmigratedSlug;

function renderLayout({
  path = "/home",
  shellUrl,
  appUrls,
  visibleApps = ["worker", "account", "holidays", "access", "service"],
  impersonation,
  unmigratedHrefs = { payroll: payrollHref, pensions: pensionsHref },
  maintenance,
  planned,
}: {
  path?: string;
  shellUrl?: string;
  appUrls?: Record<AppSlug, string>;
  visibleApps?: VisibleApps;
  impersonation?: ImpersonationState;
  unmigratedHrefs?: Record<string, string>;
  maintenance?: AppSlug[];
  planned?: Planned;
} = {}) {
  const layout = (
    <ShellLayout
      sidebarOpen={false}
      user={{
        id: "1",
        name: "Ada Lovelace",
        email: "ada@example.com",
      }}
      visibleApps={visibleApps}
      impersonation={impersonation}
      shellUrl={shellUrl}
      appUrls={appUrls}
      unmigratedHrefs={unmigratedHrefs}
      maintenance={maintenance}
      planned={planned}
      now={Date.now()}
    >
      <p>Page content</p>
    </ShellLayout>
  );
  const router = createMemoryRouter([{ path: "*", element: layout }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return screen.getByRole("navigation", { name: "Apps" });
}

describe("ShellLayout", () => {
  it("shows the page inside the navigation and Shell header", () => {
    renderLayout();

    const header = screen.getByRole("banner");
    expect(within(header).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("links each app to its path in the shell", () => {
    const nav = renderLayout();

    const links = within(nav).getAllByRole("link");
    expect(
      links.map((link) => [
        link.textContent,
        link.getAttribute("href"),
        link.getAttribute("target"),
      ]),
    ).toEqual([
      ["Home", "/home", null],
      ["Worker", "/worker", null],
      ["Account", "/account", null],
      ["Payroll", payrollHref, "_top"],
      ["Holidays", "/holidays", null],
      ["Access", "/access", null],
      ["Service", "/service", null],
    ]);
  });

  it("marks an Unmigrated Application's entry as opening outside the platform", () => {
    const nav = renderLayout();

    const payroll = within(nav).getByRole("link", { name: "Payroll" });
    expect(payroll).toHaveAttribute("title", "Opens outside the platform");
    // Its marker, an icon, follows its label.
    const marker = payroll.lastElementChild;
    expect(marker?.tagName).toBe("svg");
    expect(marker?.previousElementSibling).toHaveTextContent("Payroll");
  });

  it("leaves out an Unmigrated Application with no address on this stage", () => {
    const nav = renderLayout({ unmigratedHrefs: {} });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account", "Holidays", "Access", "Service"]);
  });

  it("records leaving for an Unmigrated Application, with its address, when its entry is clicked", async () => {
    const sent: unknown[] = [];
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: (_url: string, body: string) => {
        sent.push(...(JSON.parse(body) as unknown[]));
        return true;
      },
    });
    const user = userEvent.setup();
    const nav = renderLayout({ path: "/worker" });
    // jsdom doesn't navigate: stop it trying.
    document.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });

    await user.click(within(nav).getByRole("link", { name: "Payroll" }));

    expect(sent).toMatchObject([
      {
        app: "payroll",
        location: payrollHref,
        title: "Payroll",
        via: "navigation",
      },
    ]);
  });

  it("leaves out Holidays, Access and Service for an Account Owner, who sees Worker and Account", () => {
    const nav = renderLayout({ visibleApps: ["worker", "account"] });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account", "Payroll"]);
  });

  it("shows a gated Unmigrated Application to a User FGA says may view it", () => {
    const nav = renderLayout({
      visibleApps: ["worker", "account", pensions],
    });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Home", "/home"],
      ["Worker", "/worker"],
      ["Pensions", pensionsHref],
      ["Account", "/account"],
      ["Payroll", payrollHref],
    ]);
  });

  it("leaves out a gated Unmigrated Application for a User FGA doesn't say may view it", () => {
    const nav = renderLayout({ visibleApps: ["worker", "account"] });

    expect(
      within(nav).queryByRole("link", { name: "Pensions" }),
    ).not.toBeInTheDocument();
  });

  it("shows only Home and an ungated Unmigrated Application, where the App it follows would be, with a retry, while FGA is unavailable", () => {
    const nav = renderLayout({ visibleApps: "unavailable" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Payroll"]);
    expect(
      within(nav).getByRole("button", { name: /Try again/ }),
    ).toBeInTheDocument();
  });

  it("shows the Impersonated User's navigation, and who is impersonating them", () => {
    const nav = renderLayout({
      visibleApps: ["worker", "account"],
      impersonation: {
        offered: false,
        impersonator: { id: "2", name: "Alice", email: "alice@example.com" },
      },
    });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account", "Payroll"]);
    expect(
      within(screen.getByRole("banner")).getByRole("button", {
        name: "Alice signed in as Ada Lovelace",
      }),
    ).toBeInTheDocument();
  });

  it("links each app out to its Shell URL when framed by a bridge", () => {
    const nav = renderLayout({
      path: "/worker",
      shellUrl: "https://platform.example",
    });

    const links = within(nav).getAllByRole("link");
    expect(
      links.map((link) => [
        link.textContent,
        link.getAttribute("href"),
        link.getAttribute("target"),
      ]),
    ).toEqual([
      ["Home", "https://platform.example/home", "_top"],
      ["Worker", "https://platform.example/worker", "_top"],
      ["Account", "https://platform.example/account", "_top"],
      ["Payroll", payrollHref, "_top"],
      ["Holidays", "https://platform.example/holidays", "_top"],
      ["Access", "https://platform.example/access", "_top"],
      ["Service", "https://platform.example/service", "_top"],
    ]);
    expect(within(nav).getByRole("link", { name: "Worker" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  describe("switching back from an Impersonation", () => {
    const impersonation = {
      offered: false,
      impersonator: { id: "2", name: "Alice", email: "alice@example.com" },
    };
    const appUrls: Record<AppSlug, string> = {
      home: "https://home.example",
      worker: "https://worker.example",
      account: "https://account.example",
      holidays: "https://holidays.example",
      entities: "https://entities.example",
      time: "https://time.example",
      track: "https://track.example",
      files: "https://files.example",
      payroll: "https://payroll.example",
      expenses: "https://expenses.example",
      access: "https://access.example",
      service: "https://service.example",
      inbox: "https://inbox.example",
      settings: "https://settings.example",
    };

    afterEach(() => {
      window.history.replaceState(null, "", "/");
    });

    /** Switches back, answering with the `returnTo` it submitted. */
    async function switchBack() {
      const user = userEvent.setup();
      const button = screen.getByRole("button", {
        name: "Alice signed in as Ada Lovelace",
      });
      const form = button.ownerDocument.querySelector<HTMLFormElement>(
        'form[action="/auth/impersonation/end"]',
      )!;
      // jsdom doesn't navigate: catch the submission instead.
      let returnTo: FormDataEntryValue | null = null;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        returnTo = new FormData(form).get("returnTo");
      });
      await user.click(button);
      await user.click(
        await screen.findByRole("menuitem", { name: "Switch back to Alice" }),
      );
      return returnTo;
    }

    it("returns a Bridged Shell's top window to the Own URL its Bridge shows", async () => {
      // The Shell follows its App's Location in its own address, marked.
      window.history.replaceState(
        null,
        "",
        "/worker/jobs/42?x=1&_shell=bridge#notes",
      );
      renderLayout({
        path: "/worker/jobs/42",
        shellUrl: "https://platform.example",
        appUrls,
        impersonation,
      });

      expect(await switchBack()).toBe(
        "https://worker.example/jobs/42?x=1#notes",
      );
    });

    it("returns an unframed Shell to the Shell URL it's at", async () => {
      window.history.replaceState(null, "", "/worker/jobs/42?x=1#notes");
      renderLayout({ path: "/worker/jobs/42", impersonation });

      expect(await switchBack()).toBe(window.location.href);
    });
  });

  it("marks the app being shown as current, including deeper paths", () => {
    const nav = renderLayout({ path: "/worker/jobs/42" });

    const worker = within(nav).getByRole("link", { name: "Worker" });
    expect(worker).toHaveAttribute("aria-current", "page");
    for (const name of ["Home", "Account"]) {
      expect(within(nav).getByRole("link", { name })).not.toHaveAttribute(
        "aria-current",
      );
    }
  });

  it("links in place with NavLinks, active while the route is under them", () => {
    const nav = renderLayout({ path: "/worker/jobs/42" });

    expect(within(nav).getByRole("link", { name: "Worker" })).toHaveClass(
      "active",
    );
    for (const name of ["Home", "Account"]) {
      expect(within(nav).getByRole("link", { name })).not.toHaveClass("active");
    }
  });

  it("marks no app as current outside the apps", () => {
    const nav = renderLayout({ path: "/" });

    for (const link of within(nav).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("moves the current app when a nav link is clicked", async () => {
    const user = userEvent.setup();
    const nav = renderLayout();

    await user.click(within(nav).getByRole("link", { name: "Account" }));

    expect(within(nav).getByRole("link", { name: "Account" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Home" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  describe("Planned Maintenance", () => {
    const suite = {
      at: "2099-06-01T18:00:00Z",
      until: "2099-06-01T20:00:00Z",
      message: "Upgrading Aurora.",
    };
    const worker = { at: "2099-05-01T09:00:00Z", message: "Moving Worker." };
    const account = { at: "2099-05-02T09:00:00Z" };

    it("shows the current App's banner, in its name, above the page", () => {
      renderLayout({ path: "/worker/people", planned: { apps: { worker } } });

      const banner = screen.getByText(
        /^Worker will be under Maintenance from .*Moving Worker\.$/,
      );
      expect(
        banner.compareDocumentPosition(screen.getByText("Page content")) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("shows both the suite's banner and the current App's", () => {
      renderLayout({ path: "/worker", planned: { suite, apps: { worker } } });

      expect(
        screen.getByText(/^Pock will be under Maintenance from .*Aurora\.$/),
      ).toBeVisible();
      expect(
        screen.getByText(/^Worker will be under Maintenance from /),
      ).toBeVisible();
    });

    it("shows no other App's banner", () => {
      renderLayout({ path: "/home", planned: { apps: { worker } } });

      expect(screen.queryByText(/under Maintenance/)).not.toBeInTheDocument();
    });

    it("shows no banner for the current App while it's under Maintenance, but still the suite's", () => {
      renderLayout({
        path: "/worker",
        maintenance: ["worker"],
        planned: { suite, apps: { worker } },
      });

      expect(
        screen.queryByText(/^Worker will be under Maintenance/),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(/^Pock will be under Maintenance from /),
      ).toBeVisible();
    });

    it("shows the banner of the App moved to, not the last one's", async () => {
      const user = userEvent.setup();
      const nav = renderLayout({
        path: "/worker",
        planned: { apps: { worker, account } },
      });

      await user.click(
        within(nav).getByRole("link", {
          name: "Account (Maintenance planned)",
        }),
      );

      expect(
        screen.getByText(/^Account will be under Maintenance from /),
      ).toBeVisible();
      expect(screen.queryByText(/^Worker will be/)).not.toBeInTheDocument();
    });

    it("marks the Apps with their own announcement in the navigation, and none for the suite's", () => {
      const nav = renderLayout({ planned: { suite, apps: { worker } } });

      expect(
        within(nav).getByRole("link", { name: "Worker (Maintenance planned)" }),
      ).toHaveAttribute("title", "Maintenance planned");
      for (const name of ["Home", "Account"]) {
        expect(within(nav).getByRole("link", { name })).not.toHaveAttribute(
          "title",
        );
      }
    });

    describe("polling for what's planned", () => {
      const fiveMinutes = 5 * 60 * 1000;

      afterEach(() => {
        vi.useRealTimers();
      });

      /**
       * Stubs `fetch` with `answers`, one per call in turn (the last
       * repeated), each a response or an error to throw, and records the
       * paths asked for.
       */
      function stubFetch(...answers: (Response | Error)[]) {
        const asked: string[] = [];
        vi.stubGlobal(
          "fetch",
          vi.fn((input: RequestInfo | URL) => {
            asked.push(String(input));
            const answer = answers[Math.min(asked.length, answers.length) - 1];
            return answer instanceof Error
              ? Promise.reject(answer)
              : Promise.resolve(answer!.clone());
          }),
        );
        return asked;
      }

      const plannedResponse = (planned: object) => Response.json({ planned });

      /** Lets `ms` pass, and the polls it brings settle. */
      async function wait(ms: number) {
        await act(() => vi.advanceTimersByTimeAsync(ms));
      }

      function setVisibility(state: DocumentVisibilityState) {
        vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
        act(() => {
          document.dispatchEvent(new Event("visibilitychange"));
        });
      }

      it("adds the banner and mark of an announcement a poll returns", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const asked = stubFetch(plannedResponse({ apps: { worker } }));
        const nav = renderLayout({ path: "/worker", planned: { apps: {} } });

        await wait(fiveMinutes);

        expect(asked).toEqual(["/planned-maintenance"]);
        expect(
          screen.getByText(/^Worker will be under Maintenance from /),
        ).toBeVisible();
        expect(
          within(nav).getByRole("link", {
            name: "Worker (Maintenance planned)",
          }),
        ).toBeVisible();
      });

      it("removes the banners and mark when a poll returns none", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        stubFetch(plannedResponse({ apps: {} }));
        const nav = renderLayout({
          path: "/worker",
          planned: { suite, apps: { worker } },
        });

        await wait(fiveMinutes);

        expect(screen.queryByText(/under Maintenance/)).not.toBeInTheDocument();
        expect(
          within(nav).getByRole("link", { name: "Worker" }),
        ).not.toHaveAttribute("title");
      });

      it.each([
        [
          "a 401",
          () => Response.json({ error: "sign-in required" }, { status: 401 }),
        ],
        ["a 503", () => new Response("Under Maintenance", { status: 503 })],
        ["a network failure", () => new TypeError("Failed to fetch")],
        ["an answer that isn't JSON", () => new Response("<html></html>")],
      ])("keeps the banners and marks after %s", async (_, answer) => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const asked = stubFetch(answer());
        const nav = renderLayout({
          path: "/worker",
          planned: { suite, apps: { worker } },
        });

        await wait(fiveMinutes);

        expect(asked).toHaveLength(1);
        expect(
          screen.getByText(/^Pock will be under Maintenance from /),
        ).toBeVisible();
        expect(
          screen.getByText(/^Worker will be under Maintenance from /),
        ).toBeVisible();
        expect(
          within(nav).getByRole("link", {
            name: "Worker (Maintenance planned)",
          }),
        ).toBeVisible();
      });

      it("tries again at the next poll after a failure", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        stubFetch(
          new TypeError("Failed to fetch"),
          plannedResponse({ apps: { worker } }),
        );
        renderLayout({ path: "/worker", planned: { apps: {} } });

        await wait(fiveMinutes);
        await wait(fiveMinutes);

        expect(
          screen.getByText(/^Worker will be under Maintenance from /),
        ).toBeVisible();
      });

      it("polls every 5 minutes, not before", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const asked = stubFetch(plannedResponse({ apps: {} }));
        renderLayout({ planned: { apps: {} } });

        await wait(fiveMinutes - 1);
        expect(asked).toHaveLength(0);
        await wait(1);
        expect(asked).toHaveLength(1);
        await wait(fiveMinutes - 1);
        expect(asked).toHaveLength(1);
        await wait(1);
        expect(asked).toHaveLength(2);
      });

      it("polls when the tab is shown again, and not when it's hidden", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const asked = stubFetch(plannedResponse({ apps: { worker } }));
        renderLayout({ path: "/worker", planned: { apps: {} } });

        setVisibility("hidden");
        await wait(0);
        expect(asked).toHaveLength(0);

        setVisibility("visible");
        await wait(0);
        expect(asked).toEqual(["/planned-maintenance"]);
        expect(
          screen.getByText(/^Worker will be under Maintenance from /),
        ).toBeVisible();
      });

      it("waits 5 minutes after a poll on being shown before the next", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const asked = stubFetch(plannedResponse({ apps: {} }));
        renderLayout({ planned: { apps: {} } });

        await wait(fiveMinutes - 60 * 1000);
        setVisibility("visible");
        await wait(0);
        expect(asked).toHaveLength(1);

        await wait(fiveMinutes - 1);
        expect(asked).toHaveLength(1);
        await wait(1);
        expect(asked).toHaveLength(2);
      });

      it("stops polling once the Shell's layout is gone", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const asked = stubFetch(plannedResponse({ apps: {} }));
        renderLayout({ planned: { apps: {} } });

        cleanup();
        await wait(fiveMinutes);

        expect(asked).toHaveLength(0);
      });
    });
  });
});
