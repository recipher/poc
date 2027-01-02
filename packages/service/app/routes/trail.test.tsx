import { userContext } from "@poc/auth/react-router.server";
import { render, screen, within } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type PageView,
  type ServiceData,
  type Session,
  serviceDataContext,
} from "../data/service.server";
import Trail, { loader, meta } from "./trail";

// A reader in no zone a server runs in: an hour ahead of UTC in December.
beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Paris");
  return () => vi.unstubAllEnvs();
});

const administrator = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

const directory: Record<string, { name: string; email: string }> = {
  "auth0|bob": { name: "Bob", email: "bob@example.com" },
  "auth0|dev": { name: "Dev", email: "dev@example.com" },
};

function pageView(view: Partial<PageView> & Pick<PageView, "id">): PageView {
  return {
    revision: 1,
    userSub: "auth0|bob",
    impersonatorSub: null,
    app: "worker",
    location: "/workers",
    title: "Workers",
    via: "navigation",
    tab: "tab-1",
    time: new Date("2026-12-20T10:00:00.000Z"),
    received: new Date("2026-12-20T10:00:01.000Z"),
    ...view,
  };
}

function sessionOf(
  sid: string,
  pageViews: PageView[],
  { ended = null, status = "live" }: Partial<Session> = {},
): Session {
  return {
    sid,
    userSub: pageViews[0].userSub,
    impersonatorSub: pageViews[0].impersonatorSub,
    started: pageViews[0].time,
    lastViewed: pageViews.at(-1)!.time,
    ended,
    pageViews: pageViews.length,
    status,
  };
}

interface Stored {
  pageViews: PageView[];
  session?: Partial<Session>;
}

function serviceData(sessions: Record<string, Stored>): ServiceData {
  return {
    trail: async (sid) => sessions[sid]?.pageViews ?? [],
    session: async (sid) => {
      const stored = sessions[sid];
      return stored?.pageViews.length
        ? sessionOf(sid, stored.pageViews, stored.session)
        : undefined;
    },
    sessions: async () => [],
    user: async (sub) =>
      directory[sub] ? { sub, ...directory[sub] } : undefined,
    searchUsers: async () => [],
  };
}

function requestContext(
  user: typeof administrator,
  sessions: Record<string, Stored>,
) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(serviceDataContext, serviceData(sessions));
  return context;
}

function renderTrail(sid: string, sessions: Record<string, Stored>) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        path: "/trails/:sid",
        Component: Trail,
        loader,
        meta,
      },
    ] as unknown as Parameters<typeof createRoutesStub>[0],
    requestContext(administrator, sessions),
  );
  render(<Stub initialEntries={[`/trails/${sid}`]} />);
}

function detail(header: HTMLElement, term: string) {
  return within(header).getByText(term, { selector: "dt" }).nextElementSibling;
}

function pageViewRows() {
  return screen
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("cell").length > 0)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    );
}

describe("a Session's Trail", () => {
  it("heads it with the User's name, the Session id, its start and end in the reader's zone to the second, and how it ended", async () => {
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({ id: "a", time: new Date("2026-12-20T10:00:00Z") }),
          pageView({ id: "b", time: new Date("2026-12-20T10:05:00Z") }),
        ],
        session: {
          status: "signed-out",
          ended: new Date("2026-12-20T10:06:00Z"),
        },
      },
    });

    const header = await screen.findByRole("region", { name: "Session" });
    expect(
      within(header).getByRole("heading", { level: 2, name: "Bob" }),
    ).toBeVisible();
    expect(within(header).getByText("sid-1")).toBeVisible();
    expect(detail(header, "Started")).toHaveTextContent(
      "20 Dec 2026, 11:00:00",
    );
    expect(detail(header, "Ended")).toHaveTextContent("20 Dec 2026, 11:06:00");
    expect(header).toHaveTextContent("Signed out");
  });

  it("shows a live Session as live, with its last Page view and no end", async () => {
    renderTrail("sid-1", {
      "sid-1": { pageViews: [pageView({ id: "a" })] },
    });

    const header = await screen.findByRole("region", { name: "Session" });
    expect(detail(header, "Last Page view")).toHaveTextContent(
      "20 Dec 2026, 11:00:00",
    );
    expect(within(header).queryByText("Ended")).toBeNull();
    expect(header).toHaveTextContent("Live");
  });

  it("shows an expired Session's last Page view, as nobody knows when it ended", async () => {
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({ id: "a" }),
          pageView({ id: "b", time: new Date("2026-12-20T11:00:00Z") }),
        ],
        session: { status: "expired" },
      },
    });

    const header = await screen.findByRole("region", { name: "Session" });
    expect(detail(header, "Last Page view")).toHaveTextContent(
      "20 Dec 2026, 12:00:00",
    );
    expect(within(header).queryByText("Ended")).toBeNull();
    expect(header).toHaveTextContent("Expired");
  });

  it("names the User by their `sub` when the Management API doesn't know them", async () => {
    renderTrail("sid-1", {
      "sid-1": { pageViews: [pageView({ id: "a", userSub: "auth0|gone" })] },
    });

    expect(
      await screen.findByRole("heading", { level: 2, name: "auth0|gone" }),
    ).toBeVisible();
  });

  it("lists its Page views in time order, each with its App, how the User got there, title and Location", async () => {
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({
            id: "a",
            app: "home",
            location: "/",
            title: "Home",
            via: "open",
          }),
          pageView({
            id: "b",
            app: "worker",
            location: "/workers?status=active",
            title: "Workers",
            via: "navigation",
            time: new Date("2026-12-20T10:01:00.000Z"),
          }),
        ],
      },
    });

    await screen.findByRole("region", { name: "Session" });
    expect(pageViewRows()).toEqual([
      ["20 Dec 2026, 11:00:00", "Home", "Opened", "Home", "/"],
      [
        "20 Dec 2026, 11:01:00",
        "Worker",
        "Navigation",
        "Workers",
        "/workers?status=active",
      ],
    ]);
  });

  it("gives each browser tab a lane, Tab 1, Tab 2 in order of first use, each Page view in its own", async () => {
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({ id: "a", tab: "zz-first", title: "One" }),
          pageView({
            id: "b",
            tab: "aa-second",
            title: "Two",
            time: new Date("2026-12-20T10:01:00Z"),
          }),
          pageView({
            id: "c",
            tab: "zz-first",
            title: "Three",
            time: new Date("2026-12-20T10:02:00Z"),
          }),
        ],
      },
    });

    const trail = await screen.findByRole("table", { name: "Trail" });
    expect(
      within(trail)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Time", "Tab 1", "Tab 2"]);
    const [, ...rows] = within(trail).getAllByRole("row");
    expect(
      rows.map((row) => {
        const card = within(row).getByRole("group");
        return [
          card.getAttribute("aria-label"),
          within(card).getAllByRole("cell")[2].textContent,
        ];
      }),
    ).toEqual([
      ["Tab 1", "One"],
      ["Tab 2", "Two"],
      ["Tab 1", "Three"],
    ]);
  });

  it("marks a gap of 10 minutes or more between Page views, in any tabs", async () => {
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({ id: "a", tab: "t1", title: "One" }),
          pageView({
            id: "b",
            tab: "t2",
            title: "Two",
            time: new Date("2026-12-20T10:31:30Z"),
          }),
          pageView({
            id: "c",
            tab: "t1",
            title: "Three",
            time: new Date("2026-12-20T10:41:29Z"),
          }),
          pageView({
            id: "d",
            tab: "t1",
            title: "Four",
            time: new Date("2026-12-20T10:51:29Z"),
          }),
        ],
      },
    });

    const trail = await screen.findByRole("table", { name: "Trail" });
    const [, ...rows] = within(trail).getAllByRole("row");
    expect(
      rows.map((row) =>
        within(row).queryAllByRole("cell").length
          ? within(row).getAllByRole("cell")[3].textContent
          : row.textContent,
      ),
    ).toEqual(["One", "31 min gap", "Two", "Three", "10 min gap", "Four"]);
  });

  it("badges a Session with an Impersonation with the Impersonator's name", async () => {
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({ id: "a", impersonatorSub: "auth0|dev" }),
          pageView({ id: "b", impersonatorSub: "auth0|dev" }),
        ],
      },
    });

    const header = await screen.findByRole("region", { name: "Session" });
    expect(
      within(header).getByRole("heading", { level: 2, name: "Bob" }),
    ).toBeVisible();
    expect(within(header).getByText("Impersonated by Dev")).toBeVisible();
  });

  it("has no Impersonation badge for a User's own Session", async () => {
    renderTrail("sid-1", {
      "sid-1": { pageViews: [pageView({ id: "a" })] },
    });

    const header = await screen.findByRole("region", { name: "Session" });
    expect(within(header).queryByText(/Impersonated/)).toBeNull();
  });

  // Payroll was one until its Admission gave an App its slug (ADR 0041), and
  // the Trail keeps the Page views from before.
  it("shows leaving for an Unmigrated Application as leaving the Shell, its address a plain link", async () => {
    const address = "https://payroll.example.com/runs?month=12";
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({ id: "a", app: "worker", location: "/workers" }),
          pageView({
            id: "b",
            app: "payroll",
            location: address,
            title: "Payroll",
            via: "navigation",
            time: new Date("2026-12-20T10:01:00Z"),
          }),
        ],
      },
    });

    await screen.findByRole("region", { name: "Session" });
    const [worker, left] = pageViewRows();
    expect(worker[1]).toBe("Worker");
    expect(left.slice(1)).toEqual([
      "Payroll left the Shell",
      "Navigation",
      "Payroll",
      address,
    ]);
    const link = screen.getByRole("link", { name: address });
    expect(link).toHaveAttribute("href", address);
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("shows leaving for an App it no longer knows by its slug, still as leaving the Shell", async () => {
    const address = "https://retired.example.com/";
    renderTrail("sid-1", {
      "sid-1": {
        pageViews: [
          pageView({
            id: "a",
            app: "retired",
            location: address,
            title: "Retired",
          }),
        ],
      },
    });

    await screen.findByRole("region", { name: "Session" });
    expect(pageViewRows()[0][1]).toBe("retired left the Shell");
    expect(screen.getByRole("link", { name: address })).toHaveAttribute(
      "href",
      address,
    );
  });

  it("says a Session it has nothing of wasn't found", async () => {
    renderTrail("sid-none", {});

    expect(
      await screen.findByRole("heading", { name: "Trail not found" }),
    ).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
