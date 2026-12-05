import { render, screen, within } from "@testing-library/react";
import { testDb } from "@poc/db/testing";
import { createRoutesStub, Outlet, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createDashboardData,
  dashboardDataContext,
} from "../data/dashboard.server";
import Home, { loader, meta } from "./home";

const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: [],
};

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(dashboardDataContext, createDashboardData(db, user));
  return context;
}

/** Home under a root whose loader gives `shellOrigin`, as the App's does. */
async function renderHome({ isolated = false } = {}) {
  const shellOrigin = isolated ? undefined : "https://shell.example";
  const Stub = createRoutesStub(
    [
      {
        id: "root",
        path: "/",
        loader: () => ({ shellOrigin }),
        Component: Outlet,
        children: [{ index: true, Component: Home, loader }],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub />);
  await screen.findByRole("heading", { name: "Home" });
}

describe("Home", () => {
  it("shows the seeded Workers and Accounts counted first, then the seeded figures", async () => {
    await renderHome();

    const figures = screen.getByRole("region", { name: "Key figures" });
    const cards = figures.querySelectorAll("[data-slot=card]");
    expect([...cards].map((card) => card.textContent)).toEqual([
      "Active workers36of 48 Workers",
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
    expect(workers).toHaveTextContent("36of 48 Workers");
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
});

describe("Home's title", () => {
  it("is Home", () => {
    expect(meta()).toEqual([{ title: "Home" }]);
  });
});
