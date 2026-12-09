import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker } from "@poc/fga/testing";
import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  createRoutesStub,
  RouterContextProvider,
  useParams,
} from "react-router";
import { describe, expect, it } from "vitest";

import type { ServiceData, ServiceUser, Session } from "../data/service.server";
import { serviceDataContext } from "../data/service.server";
import Trails, { loader } from "./trails";

const administrator = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  // FGA, not the roles, decides who may use Service.
  roles: [],
};

const worker = { ...administrator, id: "auth0|bob", name: "Bob", roles: [] };

/** What FGA says of `user`: only the Administrator may view Service. */
function askerFor(user: { id: string }) {
  return fakeAsker(
    user.id === administrator.id ? { "app:service": ["can_view"] } : {},
  );
}

/** The Users the Management API knows. */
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

/** Every Session, newest first, as Service's data lists them. */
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

/** Service's data over `sessions` and `directory`. */
const serviceData: ServiceData = {
  trail: async () => [],
  session: async (sid) => sessions.find((each) => each.sid === sid),
  sessions: async (sub) =>
    sessions.filter(
      ({ userSub, impersonatorSub }) =>
        userSub === sub || impersonatorSub === sub,
    ),
  user: async (sub) => directory.find((user) => user.sub === sub),
  // Auth0 searches names and emails, here by what they contain.
  searchUsers: async (text) =>
    directory.filter(({ name, email }) =>
      `${name} ${email}`.toLowerCase().includes(text.toLowerCase()),
    ),
};

function requestContext(user: typeof administrator) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(fgaContext, askerFor(user));
  context.set(serviceDataContext, serviceData);
  return context;
}

/** The Trail picked, standing in for `trail.tsx`. */
function PickedTrail() {
  return <p>Trail of {useParams().sid}</p>;
}

function renderTrails(url: string) {
  const Stub = createRoutesStub(
    [
      {
        path: "/trails",
        Component: Trails,
        loader,
        children: [
          { index: true, Component: () => <p>Pick a Session.</p> },
          { path: ":sid", Component: PickedTrail },
        ],
      },
    ] as unknown as Parameters<typeof createRoutesStub>[0],
    requestContext(administrator),
  );
  render(<Stub initialEntries={[url]} />);
}

/** The Sessions listed under the User named `name`, as their links' text. */
async function sessionsUnder(name: string) {
  const user = await screen.findByRole("region", { name });
  return within(user)
    .queryAllByRole("link")
    .map((link) => link.textContent);
}

describe("finding a User's Sessions", () => {
  it("finds a User by name, listing their Sessions newest first with start, Page views and status", async () => {
    renderTrails("/trails?q=baker");

    expect(await sessionsUnder("Bob Baker")).toEqual([
      "20 Dec 2026, 10:00·3 Page views·Signed out",
      "19 Dec 2026, 09:00·12 Page views·Expired",
    ]);
    expect(screen.getByText("Pick a Session.")).toBeVisible();
  });

  it("finds a User by email", async () => {
    renderTrails("/trails?q=carol%40example.org");

    expect(await sessionsUnder("Carol Chen")).toEqual([
      "20 Dec 2026, 11:00·4 Page views·Live·Impersonated by Dev Patel",
    ]);
  });

  it("lists a Session with an Impersonation under the Impersonator too", async () => {
    renderTrails("/trails?q=dev%20patel");

    expect(await sessionsUnder("Dev Patel")).toEqual([
      "20 Dec 2026, 11:00·4 Page views·Live·Impersonating Carol Chen",
      "18 Dec 2026, 08:00·1 Page view·Live",
    ]);
  });

  it("takes a pasted sub straight to that User's Sessions", async () => {
    renderTrails("/trails?q=auth0%7Cbob");

    expect(await sessionsUnder("Bob Baker")).toHaveLength(2);
    expect(screen.getAllByRole("region")).toHaveLength(1);
  });

  it("takes a pasted Session id straight to its Trail, beside its User's Sessions", async () => {
    renderTrails("/trails?q=sid-bob-1");

    expect(await screen.findByText("Trail of sid-bob-1")).toBeVisible();
    expect(await sessionsUnder("Bob Baker")).toHaveLength(2);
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

  it("says when nobody matches", async () => {
    renderTrails("/trails?q=zed");
    expect(await screen.findByText(/No Users match/)).toHaveTextContent(
      "No Users match zed.",
    );
  });

  it("says a User with no Sessions has none", async () => {
    const quiet = { sub: "auth0|quiet", name: "Quinn", email: "q@x.com" };
    directory.push(quiet);
    try {
      renderTrails("/trails?q=quinn");
      const user = await screen.findByRole("region", { name: "Quinn" });
      expect(user).toHaveTextContent("No Sessions.");
    } finally {
      directory.pop();
    }
  });

  it("shows nothing before a search", async () => {
    renderTrails("/trails");

    expect(
      await screen.findByRole("search", { name: "Search Users" }),
    ).toBeVisible();
    expect(screen.queryAllByRole("region")).toEqual([]);
  });

  it("is missing for anyone but an Administrator, even as data", async () => {
    const load = (user: typeof administrator) =>
      loader({
        request: new Request("https://service.test/trails?q=bob"),
        params: {},
        context: requestContext(user),
      } as unknown as Parameters<typeof loader>[0]);

    await expect(load(worker)).rejects.toMatchObject({
      init: { status: 404 },
    });
    await expect(load(administrator)).resolves.toMatchObject({ q: "bob" });
  });
});
