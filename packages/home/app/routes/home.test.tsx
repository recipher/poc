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
  it("shows the key figures", async () => {
    await renderHome();

    const figures = screen.getByRole("region", { name: "Key figures" });
    expect(within(figures).getByText("Active workers")).toBeInTheDocument();
    expect(within(figures).getByText("42")).toBeInTheDocument();
    expect(within(figures).getByText("Revenue")).toBeInTheDocument();
    expect(within(figures).getByText("£48,250")).toBeInTheDocument();
  });

  it("links the whole Active workers and Open accounts cards to their Apps' lists, through the Shell", async () => {
    await renderHome();

    const figures = screen.getByRole("region", { name: "Key figures" });
    const workers = within(figures).getByRole("link", {
      name: /Active workers/,
    });
    expect(workers).toHaveAttribute("href", "https://shell.example/worker");
    expect(workers).toHaveTextContent("42");
    const accounts = within(figures).getByRole("link", {
      name: /Open accounts/,
    });
    expect(accounts).toHaveAttribute("href", "https://shell.example/account");
    expect(accounts).toHaveTextContent("128");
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

  it("shows recent activity newest first, with fixed times", async () => {
    await renderHome();

    expect(
      screen.getByRole("heading", { name: "Recent activity" }),
    ).toBeInTheDocument();
    const items = within(
      screen
        .getByRole("heading", { name: "Recent activity" })
        .closest("[data-slot=card]") as HTMLElement,
    ).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items[0]).toHaveTextContent(
      "Alice Chen completed a boiler service in London",
    );
    expect(within(items[0]).getByText("Thu 09:42")).toHaveAttribute(
      "datetime",
      "2026-12-03T09:42:00.000Z",
    );
    expect(items[5]).toHaveTextContent("Fairway Lettings cancelled their plan");
  });

  it("charts the week from Mon to Sun, the busiest day full height", async () => {
    await renderHome();

    expect(
      screen.getByRole("heading", { name: "This week" }),
    ).toBeInTheDocument();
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
