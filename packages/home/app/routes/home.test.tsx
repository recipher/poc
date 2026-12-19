import { fireEvent, render, screen, within } from "@testing-library/react";
import { userContext } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { fgaContext } from "@poc/fga/react-router.server";
import { type FakeAsker, fakeAsker, type Grants } from "@poc/fga/testing";
import { createRoutesStub, Outlet, RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createDashboardData,
  dashboardDataContext,
} from "../data/dashboard.server";
import Home, { loader, meta } from "./home";

// Nudges reach the page from the Shell's broker: what matters here is which
// kinds the page listens for, if any.
const nudges = vi.hoisted(() => ({ useNudges: vi.fn() }));
vi.mock("@poc/nudge/react-router", () => nudges);

beforeEach(() => {
  nudges.useNudges.mockClear();
});

const db = await testDb<DB>();

const user = {
  id: "auth0|lucy",
  name: "Lucy Fraser",
  email: "lucy@example.com",
};

/** Each kind of User's grants, as FGA would answer Home's questions. */
const administrator: Grants = {
  "platform:poc": ["administrator"],
  "app:worker": ["can_view"],
  "app:account": ["can_view"],
};
const accountOwner: Grants = {
  "app:worker": ["can_view"],
  "app:account": ["can_view"],
};
const worker: Grants = { "app:worker": ["can_view"] };
const ownsNothing: Grants = {};

/** A request's context, as the root middleware leaves it, asking `fga`. */
function requestContext(fga: FakeAsker) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(fgaContext, fga);
  context.set(dashboardDataContext, createDashboardData(db, user));
  return context;
}

/**
 * Home, for a User FGA answers with `grants` (or doesn't answer), under a
 * root whose loader gives `shellOrigin`, as the App's does.
 */
async function renderHome({
  grants = administrator,
  unavailable = false,
  isolated = false,
}: { grants?: Grants; unavailable?: boolean; isolated?: boolean } = {}) {
  const fga = fakeAsker(grants, { unavailable });
  const shellOrigin = isolated ? undefined : "https://shell.example";
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        path: "/",
        loader: () => ({ shellOrigin }),
        Component: Outlet,
        children: [{ index: true, Component: Home, loader }],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(fga),
  );
  render(<Stub />);
  await screen.findByRole("heading", { name: "Home" });
  return fga;
}

describe("Home, for an Administrator", () => {
  it("shows the seeded Workers and Accounts counted first, then the seeded figures", async () => {
    await renderHome();

    const figures = screen.getByRole("region", { name: "Key figures" });
    const cards = figures.querySelectorAll("[data-slot=card]");
    expect([...cards].map((card) => card.textContent)).toEqual([
      "Active workers51of 63 Workers",
      "Open accounts7of 8 Accounts",
      "Jobs this week317+12% on last week",
      "Revenue£48,250+8% on last week",
    ]);
  });

  it("links the whole Active workers and Open accounts cards to their Apps' lists, through the Shell", async () => {
    await renderHome();

    const figures = screen.getByRole("region", { name: "Key figures" });
    const workers = within(figures).getByRole("link", {
      name: /Active workers/,
    });
    expect(workers).toHaveAttribute("href", "https://shell.example/worker");
    expect(workers).toHaveTextContent("51of 63 Workers");
    const accounts = within(figures).getByRole("link", {
      name: /Open accounts/,
    });
    expect(accounts).toHaveAttribute("href", "https://shell.example/account");
    expect(accounts).toHaveTextContent("7of 8 Accounts");
    expect(within(figures).getAllByRole("link")).toHaveLength(2);
  });

  it("shows the cards' links disabled without a Shell, as in Isolation", async () => {
    await renderHome({ isolated: true });

    const figures = screen.getByRole("region", { name: "Key figures" });
    const links = within(figures).getAllByRole("link");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).not.toHaveAttribute("href");
      expect(link).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("shows no recent activity", async () => {
    await renderHome();

    expect(
      screen.queryByRole("heading", { name: "Recent activity" }),
    ).not.toBeInTheDocument();
  });

  it("charts the week from Mon to Sun, full width, the busiest day full height", async () => {
    await renderHome();

    const heading = screen.getByRole("heading", { name: "This week" });
    // Full width: the card sits straight in the page, not in a grid beside
    // another card.
    expect(heading.closest("[data-slot=card]")?.parentElement).toBe(
      screen.getByRole("main"),
    );
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
      expect(screen.getByText(day)).toBeInTheDocument();
    }
    const wednesday = screen.getByText("Wed").closest("li")!;
    expect(
      wednesday.querySelector<HTMLElement>("[aria-hidden]")!.style.height,
    ).toBe("100%");
  });

  it("refreshes on worker and account Nudges", async () => {
    await renderHome();

    expect(nudges.useNudges).toHaveBeenCalledWith({
      kinds: ["worker", "account"],
    });
  });

  it("shows no Apps' cards", async () => {
    await renderHome();

    expect(
      screen.queryByRole("region", { name: "Your Apps" }),
    ).not.toBeInTheDocument();
  });
});

describe("Home, for everyone else", () => {
  it("asks FGA once, in one BatchCheck, whether the User sees Worker and Account and is an Administrator", async () => {
    const fga = fakeAsker(accountOwner);
    const asked = vi.spyOn(fga, "checkEach");
    const others = [
      vi.spyOn(fga, "check"),
      vi.spyOn(fga, "can"),
      vi.spyOn(fga, "visibleApps"),
    ];

    await loader({
      context: requestContext(fga),
    } as unknown as Parameters<typeof loader>[0]);

    expect(asked).toHaveBeenCalledOnce();
    expect(asked).toHaveBeenCalledWith([
      { object: "app:worker", relation: "can_view" },
      { object: "app:account", relation: "can_view" },
      { object: "platform:poc", relation: "administrator" },
    ]);
    for (const other of others) expect(other).not.toHaveBeenCalled();
  });

  it("shows an Account Owner a Workers and an Accounts card, with no figures and no chart", async () => {
    await renderHome({ grants: accountOwner });

    const apps = screen.getByRole("region", { name: "Your Apps" });
    const cards = within(apps).getAllByRole("link");
    expect(cards.map((card) => card.getAttribute("href"))).toEqual([
      "https://shell.example/worker",
      "https://shell.example/account",
    ]);
    expect(cards[0]).toHaveTextContent(/^Workers.+/);
    expect(cards[1]).toHaveTextContent(/^Accounts.+/);
    expect(apps).not.toHaveTextContent(/\d/);
    expect(
      screen.queryByRole("region", { name: "Key figures" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "This week" }),
    ).not.toBeInTheDocument();
  });

  it("shows a Worker only the Workers card, linking to the Worker App", async () => {
    await renderHome({ grants: worker });

    const apps = screen.getByRole("region", { name: "Your Apps" });
    const cards = within(apps).getAllByRole("link");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveAttribute("href", "https://shell.example/worker");
    expect(cards[0]).toHaveTextContent(/^Workers/);
  });

  it("listens for no Nudges", async () => {
    await renderHome({ grants: accountOwner });

    expect(nudges.useNudges).not.toHaveBeenCalled();
  });

  it("greets a User who owns nothing and says they don't own any Workers or Accounts yet", async () => {
    await renderHome({ grants: ownsNothing });

    expect(screen.getByText("Hello, Lucy Fraser.")).toBeInTheDocument();
    expect(
      screen.getByText("You don’t own any Workers or Accounts yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Your Apps" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Key figures" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("Home, while FGA is unavailable", () => {
  it("shows no figures or cards, but a notice and a retry", async () => {
    await renderHome({ unavailable: true });

    expect(
      screen.getByText(
        "Home couldn’t check which Apps you can use. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Key figures" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Your Apps" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("You don’t own any Workers or Accounts yet."),
    ).not.toBeInTheDocument();
    expect(nudges.useNudges).not.toHaveBeenCalled();
  });

  it("shows the User's Apps once FGA answers a retry", async () => {
    const fga = await renderHome({ grants: worker, unavailable: true });

    fga.unavailable = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    const apps = await screen.findByRole("region", { name: "Your Apps" });
    expect(within(apps).getByRole("link")).toHaveAttribute(
      "href",
      "https://shell.example/worker",
    );
    expect(screen.queryByText(/Home couldn’t check/)).not.toBeInTheDocument();
  });
});

describe("Home's title", () => {
  it("is Home", () => {
    expect(meta()).toEqual([{ title: "Home" }]);
  });
});

describe("Home's App header", () => {
  it.each([
    ["an Administrator", administrator],
    ["an Account Owner", accountOwner],
    ["a User who owns nothing", ownsNothing],
  ])(
    "opens for %s with Home as the page's one h1, in its App header",
    async (_, grants) => {
      await renderHome({ grants });

      expect(
        screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
      ).toEqual(["Home"]);
      expect(
        within(screen.getByRole("banner")).getByRole("heading", { level: 1 }),
      ).toHaveTextContent("Home");
    },
  );
});
