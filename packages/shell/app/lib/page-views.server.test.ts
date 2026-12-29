import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import type { PageViewedEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  pageViewsAction,
  passSignedOutAt,
  type PageViewEntry,
} from "./page-views.server";

const bob = {
  id: "auth0|bob",
  name: "Bob",
  email: "bob@example.com",
};
const alice = { ...bob, id: "auth0|alice", name: "Alice" };

const received = new Date("2026-12-20T10:00:05.000Z");

/** A Page view as the Shell's browser side sends it. */
function entry(
  n: number,
  overrides: Partial<Record<keyof PageViewEntry, unknown>> = {},
) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    revision: 1,
    app: "worker",
    location: "/workers",
    title: "Workers",
    via: "app",
    tab: "tab-1",
    time: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

/** The context the auth middleware leaves for `user`'s Session `sid`. */
function signedIn(
  sid = "sid-1",
  user = bob,
  impersonator?: typeof alice,
): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(sidContext, sid);
  context.set(userContext, user);
  context.set(impersonationContext, {
    offered: false,
    ...(impersonator && { impersonator }),
  });
  return context;
}

/** The Shell's own URL, its `SHELL_URL`. */
const shellUrl = "https://poc.example";

/** What a browser sends from a page on the Shell's own origin. */
const fromTheShell = { Origin: shellUrl };

function post(
  body: unknown,
  headers: Record<string, string>,
  url = `${shellUrl}/page-views`,
) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/**
 * Posts `body` to the endpoint, in `context`, publishing to `publisher`,
 * from the Shell's own origin unless `request` says otherwise.
 */
async function send(
  body: unknown,
  context = signedIn(),
  publisher = memoryPublisher<PageViewedEvent>(),
  request = post(body, fromTheShell),
) {
  const action = pageViewsAction({ publisher, now: () => received, shellUrl });
  const response = await action({ request, context });
  return { response, publisher, published: publisher.published };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the Page views endpoint", () => {
  it("puts each Page view on the Bus with the Session, User and received time from the Shell's own Session", async () => {
    const { response, published } = await send([entry(1)]);

    expect(response.status).toBe(204);
    expect(published).toEqual([
      {
        source: "poc.shell",
        detailType: "Page viewed",
        detail: {
          ...entry(1),
          sid: "sid-1",
          user: "auth0|bob",
          impersonator: null,
          received: "2026-12-20T10:00:05.000Z",
        },
      },
    ]);
  });

  it("records an Impersonated User's Page views as theirs, with the Impersonator beside", async () => {
    const { published } = await send([entry(1)], signedIn("sid-2", bob, alice));

    expect(published[0].detail).toMatchObject({
      sid: "sid-2",
      user: "auth0|bob",
      impersonator: "auth0|alice",
    });
  });

  it("takes nothing about the Session or User from the browser", async () => {
    const { published } = await send([
      {
        ...entry(1),
        sid: "sid-forged",
        user: "auth0|mallory",
        impersonator: "auth0|mallory",
        received: "2020-01-01T00:00:00.000Z",
      },
    ]);

    expect(published[0].detail).toMatchObject({
      sid: "sid-1",
      user: "auth0|bob",
      impersonator: null,
      received: "2026-12-20T10:00:05.000Z",
    });
  });

  it("drops a request without a live Session, still answering 204", async () => {
    const { response, publisher } = await send(
      [entry(1)],
      new RouterContextProvider(),
    );

    expect(response.status).toBe(204);
    expect(publisher.batches).toEqual([]);
  });

  it("drops malformed entries one by one, keeping the rest", async () => {
    const { published } = await send([
      entry(1, { app: "pensions" }),
      entry(2, { via: "teleport" }),
      entry(3, { location: `/${"a".repeat(2048)}` }),
      entry(4, { title: "t".repeat(513) }),
      { ...entry(5), revision: "one" },
      "not a Page view",
      entry(6, { location: `/${"a".repeat(2047)}`, title: "t".repeat(512) }),
      entry(7, { app: "holidays", via: "open" }),
    ]);

    expect(published.map((event) => event.detail.id)).toEqual([
      entry(6).id,
      entry(7).id,
    ]);
  });

  it("takes leaving for an Unmigrated Application, with its slug as the App and its address as the Location", async () => {
    const leaving = entry(1, {
      app: "payroll",
      location: "https://payroll.example/home",
      title: "Payroll",
      via: "navigation",
    });

    const { published } = await send([leaving]);

    expect(published.map((event) => event.detail)).toMatchObject([
      {
        app: "payroll",
        location: "https://payroll.example/home",
        title: "Payroll",
        via: "navigation",
      },
    ]);
  });

  it("counts a Location's size in bytes", async () => {
    const { published } = await send([
      entry(1, { location: `/${"é".repeat(1024)}` }),
    ]);

    expect(published).toEqual([]);
  });

  it("drops anything after the 50th entry", async () => {
    const entries = Array.from({ length: 53 }, (_, n) => entry(n + 1));

    const { published } = await send(entries);

    expect(published).toHaveLength(50);
    expect(published.at(-1)?.detail.id).toBe(entry(50).id);
  });

  it("drops a body that isn't a list of Page views, still answering 204", async () => {
    for (const body of ["{not json", { pageViews: [entry(1)] }, ""]) {
      const { response, publisher } = await send(body);

      expect(response.status).toBe(204);
      expect(publisher.batches).toEqual([]);
    }
  });

  it("redacts credential-like query parameters, in the search and the hash", async () => {
    const { published } = await send([
      entry(1, {
        location:
          "/settings/confirm?token=abc123&tab=email&code=x1&STATE=s#access_token=at&id_token=it&keep=1",
      }),
      entry(2, { location: "/workers?status=active&tokens=3#top" }),
    ]);

    expect(published.map((event) => event.detail.location)).toEqual([
      "/settings/confirm?token=redacted&tab=email&code=redacted&STATE=redacted#access_token=redacted&id_token=redacted&keep=1",
      "/workers?status=active&tokens=3#top",
    ]);
  });

  it("puts the Page views on the Bus 10 at a time", async () => {
    const entries = Array.from({ length: 23 }, (_, n) => entry(n + 1));

    const { publisher } = await send(entries);

    expect(publisher.batches.map((batch) => batch.length)).toEqual([10, 10, 3]);
    expect(publisher.published).toHaveLength(23);
  });

  it("still answers 204 when the Bus refuses or fails, only logging it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const refusing = memoryPublisher<PageViewedEvent>({
      refuses: (event) => event.detail.id === entry(2).id,
    });
    const failing = memoryPublisher<PageViewedEvent>({
      throws: new Error("EventBridge is down"),
    });

    const refused = await send([entry(1), entry(2)], signedIn(), refusing);
    const failed = await send([entry(1)], signedIn(), failing);

    expect(refused.response.status).toBe(204);
    expect(refused.published.map((event) => event.detail.id)).toEqual([
      entry(1).id,
    ]);
    expect(failed.response.status).toBe(204);
    expect(error).toHaveBeenCalledWith(
      "Page views weren't put on the Bus:",
      expect.objectContaining({ name: "PublishError" }),
    );
    expect(error).toHaveBeenCalledWith(
      "Page views weren't put on the Bus:",
      new Error("EventBridge is down"),
    );
  });
});

describe("the Page views endpoint's origin check", () => {
  it("drops a request from a foreign origin, answering 204 as signed out", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = [entry(1)];
    const { response, publisher } = await send(
      body,
      signedIn(),
      undefined,
      post(body, { Origin: "https://evil.example" }),
    );

    expect(response.status).toBe(204);
    expect(publisher.batches).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      "Page views dropped: not from the Shell's origin",
    );
  });

  it("drops a request without an Origin, answering 204 as signed out", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = [entry(1)];
    const { response, publisher } = await send(
      body,
      signedIn(),
      undefined,
      post(body, {}),
    );

    expect(response.status).toBe(204);
    expect(publisher.batches).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      "Page views dropped: not from the Shell's origin",
    );
  });

  it("drops a request from an App's origin, which no Shell page runs on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = [entry(1)];
    const { publisher } = await send(
      body,
      signedIn(),
      undefined,
      post(body, { Origin: "https://worker.poc.example" }),
    );

    expect(publisher.batches).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      "Page views dropped: not from the Shell's origin",
    );
  });

  it("takes a request from the Shell's own origin, judged by its public URL rather than the request's", async () => {
    // Behind CloudFront the server sees its own address, not the public one.
    const body = [entry(1)];
    const { published } = await send(
      body,
      signedIn(),
      undefined,
      post(body, fromTheShell, "https://abc123.lambda-url.aws/page-views"),
    );

    expect(published.map((event) => event.detail.id)).toEqual([entry(1).id]);
  });

  it("takes a Bridged Shell's request: it's framed from the Shell's origin inside an App's Own URL", async () => {
    const body = [entry(1, { via: "bridge" })];
    const { published } = await send(
      body,
      signedIn(),
      undefined,
      post(body, {
        Origin: shellUrl,
        Referer: `${shellUrl}/worker/workers/1?_shell=bridge`,
      }),
    );

    expect(published.map((event) => event.detail.via)).toEqual(["bridge"]);
  });

  it("drops everything when the Shell has no URL of its own", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const publisher = memoryPublisher<PageViewedEvent>();
    const action = pageViewsAction({ publisher, shellUrl: undefined });

    const response = await action({
      request: post([entry(1)], fromTheShell),
      context: signedIn(),
    });

    expect(response.status).toBe(204);
    expect(publisher.batches).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      "Page views dropped: not from the Shell's origin",
    );
  });
});

describe("passSignedOutAt", () => {
  /** An auth middleware that answers a signed-out request itself. */
  const signedOut = async () => new Response("sign in", { status: 302 });
  /** One that lets a signed-in request on. */
  const signedInMiddleware = (_args: unknown, next: () => Promise<Response>) =>
    next();

  function run(
    path: string,
    middleware: typeof signedOut | typeof signedInMiddleware,
  ) {
    const next = vi.fn(async () => new Response(null, { status: 204 }));
    const url = new URL(path, "https://poc.example");
    const response = passSignedOutAt("/page-views", middleware)(
      {
        request: new Request(url, { method: "POST" }),
        url,
        context: new RouterContextProvider(),
        params: {},
        pattern: "/*",
      },
      next,
    ) as Promise<Response>;
    return { response, next };
  }

  it("lets a signed-out request to the path on, with no Session, rather than to sign in", async () => {
    const { response, next } = run("/page-views", signedOut);

    expect((await response).status).toBe(204);
    expect(next).toHaveBeenCalledOnce();
  });

  it("drops a beacon the auth middleware refuses by its Origin, still answering 204", async () => {
    const publisher = memoryPublisher<PageViewedEvent>();
    const request = post([entry(1)], { Origin: "https://evil.example" });
    const context = new RouterContextProvider();

    const response = (await passSignedOutAt(
      "/page-views",
      async () => new Response("refused", { status: 403 }),
    )(
      {
        request,
        url: new URL(request.url),
        context,
        params: {},
        pattern: "/*",
      },
      async () =>
        pageViewsAction({ publisher, shellUrl })({ request, context }),
    )) as Response;

    expect(response.status).toBe(204);
    expect(publisher.published).toEqual([]);
  });

  it("leaves a signed-out request to anywhere else to the auth middleware", async () => {
    const { response, next } = run("/worker", signedOut);

    expect((await response).status).toBe(302);
    expect(next).not.toHaveBeenCalled();
  });

  it("lets a signed-in request to the path on once", async () => {
    const { response, next } = run("/page-views", signedInMiddleware);

    expect((await response).status).toBe(204);
    expect(next).toHaveBeenCalledOnce();
  });
});
