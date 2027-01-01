import { userContext } from "@poc/auth/react-router.server";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createRoutesStub,
  RouterContextProvider,
  useParams,
} from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ServiceData, ServiceUser, Session } from "../data/service.server";
import { serviceDataContext } from "../data/service.server";
import Trails, { loader } from "./trails";
import NoTrailChosen from "./trails-index";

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

const directory: ServiceUser[] = [
  { sub: "auth0|bob", name: "Bob Baker", email: "bob@example.com" },
  { sub: "auth0|carol", name: "Carol Chen", email: "carol@example.org" },
  { sub: "auth0|dev", name: "Dev Patel", email: "dev@example.com" },
];

function session(
  sid: string,
  userSub: string,
  started: string,
  more: Partial<Session> = {},
): Session {
  return {
    sid,
    userSub,
    impersonatorSub: null,
    started: new Date(started),
    lastViewed: new Date(started),
    ended: null,
    pageViews: 1,
    status: "live",
    ...more,
  };
}

const sessions: Session[] = [
  session("sid-carol-2", "auth0|carol", "2026-12-20T11:00:00Z", {
    impersonatorSub: "auth0|dev",
    pageViews: 4,
  }),
  session("sid-bob-2", "auth0|bob", "2026-12-20T10:00:00Z", {
    pageViews: 3,
    status: "signed-out",
    ended: new Date("2026-12-20T10:30:00Z"),
  }),
  session("sid-bob-1", "auth0|bob", "2026-12-19T09:00:00Z", {
    pageViews: 12,
    status: "expired",
  }),
  session("sid-dev-1", "auth0|dev", "2026-12-18T08:00:00Z"),
];

const serviceData: ServiceData = {
  trail: async () => [],
  session: async (sid) => sessions.find((each) => each.sid === sid),
  sessions: async (sub) =>
    sessions.filter(
      ({ userSub, impersonatorSub }) =>
        userSub === sub || impersonatorSub === sub,
    ),
  user: async (sub) => directory.find((user) => user.sub === sub),
  searchUsers: async (text) =>
    directory.filter(({ name, email }) =>
      `${name} ${email}`.toLowerCase().includes(text.toLowerCase()),
    ),
};

function requestContext(user: typeof administrator) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(serviceDataContext, serviceData);
  return context;
}

function PickedTrail() {
  return <p>Trail of {useParams().sid}</p>;
}

function renderTrails(url: string) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        path: "/trails",
        Component: Trails,
        loader,
        children: [
          { index: true, Component: NoTrailChosen },
          { path: ":sid", Component: PickedTrail },
        ],
      },
    ] as unknown as Parameters<typeof createRoutesStub>[0],
    requestContext(administrator),
  );
  render(<Stub initialEntries={[url]} />);
}

async function sessionsUnder(name: string) {
  const user = await screen.findByRole("list", { name });
  return within(user)
    .queryAllByRole("link")
    .map((link) => link.textContent);
}

describe("Service's App header", () => {
  it("heads Trails with Service, its one h1, the column still labelled", async () => {
    renderTrails("/trails?q=baker");

    const banner = within(await screen.findByRole("banner"));
    expect(
      banner.getByRole("heading", { level: 1, name: "Service" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const column = within(screen.getByRole("region", { name: "Trails" }));
    expect(column.getByRole("searchbox")).toBeInTheDocument();
    expect(
      column.queryByRole("heading", { name: "Trails" }),
    ).not.toBeInTheDocument();
  });
});

describe("finding a User's Sessions", () => {
  it("finds a User by name, listing their Sessions newest first with start in the reader's zone, Page views and status", async () => {
    renderTrails("/trails?q=baker");

    expect(await sessionsUnder("Bob Baker")).toEqual([
      "20 Dec 2026, 11:003 Page viewsSigned out",
      "19 Dec 2026, 10:0012 Page viewsExpired",
    ]);
    expect(screen.getByText("Choose a Trail")).toBeVisible();
  });

  it("finds a User by email", async () => {
    renderTrails("/trails?q=carol%40example.org");

    expect(await sessionsUnder("Carol Chen")).toEqual([
      "20 Dec 2026, 12:004 Page viewsImpersonated by Dev PatelLive",
    ]);
  });

  it("lists a Session with an Impersonation under the Impersonator too", async () => {
    renderTrails("/trails?q=dev%20patel");

    expect(await sessionsUnder("Dev Patel")).toEqual([
      "20 Dec 2026, 12:004 Page viewsImpersonating Carol ChenLive",
      "18 Dec 2026, 09:001 Page viewLive",
    ]);
  });

  it("takes a pasted sub straight to that User's Sessions", async () => {
    renderTrails("/trails?q=auth0%7Cbob");

    expect(await sessionsUnder("Bob Baker")).toHaveLength(2);
  });

  it("takes a pasted Session id straight to its Trail, beside its User's Sessions", async () => {
    renderTrails("/trails?q=sid-bob-1");

    expect(await screen.findByText("Trail of sid-bob-1")).toBeVisible();
    expect(await sessionsUnder("Bob Baker")).toHaveLength(2);
  });

  it("goes on from a pasted Session id to its User's other Sessions, and back to the list", async () => {
    renderTrails("/trails?q=sid-bob-1");
    await screen.findByText("Trail of sid-bob-1");

    fireEvent.click(screen.getByRole("link", { name: /Signed out/ }));
    expect(await screen.findByText("Trail of sid-bob-2")).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "Back to Trails" }));
    expect(await screen.findByText("Choose a Trail")).toBeVisible();
    expect(await sessionsUnder("Bob Baker")).toHaveLength(2);
  });

  it("lists a Session once when a search finds both its User and its Impersonator", async () => {
    renderTrails("/trails?q=e");

    await screen.findByRole("list", { name: "Carol Chen" });
    expect(screen.getAllByRole("link", { name: /Impersonat/ })).toHaveLength(1);
    expect(await sessionsUnder("Dev Patel")).toEqual([
      "18 Dec 2026, 09:001 Page viewLive",
    ]);
  });

  it("keeps two Users with one name apart", async () => {
    const twin = { sub: "auth0|bob2", name: "Bob Baker", email: "b2@x.com" };
    directory.splice(1, 0, twin);
    try {
      renderTrails("/trails?q=baker");

      expect(await sessionsUnder("Bob Baker (auth0|bob)")).toHaveLength(2);
      expect(
        screen.getByRole("list", { name: "Bob Baker (auth0|bob2)" }),
      ).toHaveTextContent("No Trails");
    } finally {
      directory.splice(1, 1);
    }
  });

  it("opens a Session's Trail from the list, keeping the search", async () => {
    renderTrails("/trails?q=baker");

    fireEvent.click(
      (await screen.findAllByRole("link", { name: /Signed out/ }))[0],
    );

    expect(await screen.findByText("Trail of sid-bob-2")).toBeVisible();
    expect(screen.getByRole("link", { name: /Signed out/ })).toHaveAttribute(
      "href",
      "/trails/sid-bob-2?q=baker",
    );
    expect(screen.getByRole("link", { name: /Signed out/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("names a search that finds nobody, and clears it", async () => {
    renderTrails("/trails?q=zed");

    expect(await screen.findByText("No Trails match")).toBeVisible();
    expect(screen.getByText("You searched for “zed”.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() =>
      expect(screen.queryByText("No Trails match")).toBeNull(),
    );
  });

  it("says a User with no Sessions has no Trails", async () => {
    const quiet = { sub: "auth0|quiet", name: "Quinn", email: "q@x.com" };
    directory.push(quiet);
    try {
      renderTrails("/trails?q=quinn");
      const user = await screen.findByRole("list", { name: "Quinn" });
      expect(user).toHaveTextContent("No Trails");
      expect(within(user).queryByRole("link")).toBeNull();
    } finally {
      directory.pop();
    }
  });

  it("says what to search for before a search", async () => {
    renderTrails("/trails");

    expect(
      await screen.findByRole("search", { name: "Search Trails" }),
    ).toBeVisible();
    expect(
      screen.getByText("Search for a User to see their Trails."),
    ).toBeVisible();
    expect(screen.queryAllByRole("list")).toEqual([]);
  });
});
