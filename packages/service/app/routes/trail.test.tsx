import { userContext } from "@poc/auth/react-router.server";
import { render, screen, within } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import {
  type PageView,
  type ServiceData,
  serviceDataContext,
} from "../data/service.server";
import Trail, { loader, meta } from "./trail";

const administrator = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};

const worker = { ...administrator, id: "auth0|bob", name: "Bob", roles: [] };

function pageView(view: Partial<PageView> & Pick<PageView, "id">): PageView {
  return {
    revision: 1,
    user: "auth0|bob",
    impersonator: null,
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

/** Sessions' Trails, as Service's data reads them, by `sid`. */
function serviceData(trails: Record<string, PageView[]>): ServiceData {
  return {
    trail: async (sid) => trails[sid] ?? [],
    session: async () => undefined,
  };
}

function requestContext(
  user: typeof administrator,
  trails: Record<string, PageView[]>,
) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(serviceDataContext, serviceData(trails));
  return context;
}

function load(user: typeof administrator, sid: string) {
  return loader({
    request: new Request(`https://service.test/trails/${sid}`),
    params: { sid },
    context: requestContext(user, {}),
  } as unknown as Parameters<typeof loader>[0]);
}

function renderTrail(sid: string, trails: Record<string, PageView[]>) {
  const Stub = createRoutesStub(
    [
      {
        path: "/trails/:sid",
        Component: Trail,
        loader,
        meta,
      },
    ] as unknown as Parameters<typeof createRoutesStub>[0],
    requestContext(administrator, trails),
  );
  render(<Stub initialEntries={[`/trails/${sid}`]} />);
}

describe("a Session's Trail", () => {
  it("lists its Page views in time order, each with its App, title and Location", async () => {
    renderTrail("sid-1", {
      "sid-1": [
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
    });

    expect(await screen.findByRole("heading", { name: "Trail" })).toBeVisible();
    expect(screen.getByText("sid-1")).toBeVisible();
    const [, ...rows] = screen.getAllByRole("row");
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole("cell")
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      [expect.any(String), "Home", "open", "Home", "/"],
      [
        expect.any(String),
        "Worker",
        "navigation",
        "Workers",
        "/workers?status=active",
      ],
    ]);
  });

  it("says when the Session has no Page views", async () => {
    renderTrail("sid-none", {});

    expect(
      await screen.findByText("No Page views in this Session."),
    ).toBeVisible();
  });

  it("is missing for anyone but an Administrator, even as data", async () => {
    await expect(load(worker, "sid-1")).rejects.toMatchObject({
      init: { status: 404 },
    });
    await expect(load(administrator, "sid-1")).resolves.toEqual({
      sid: "sid-1",
      pageViews: [],
    });
  });
});
