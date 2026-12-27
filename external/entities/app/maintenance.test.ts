// @vitest-environment node
import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

// Entities under Maintenance (ADR 0048): its root's middleware, run as React
// Router runs it, answers before sign-in, so no loader or action ever runs.

const since = "2026-12-10T09:00:00Z";
const until = "2099-12-10T12:00:00Z";

afterEach(() => {
  vi.unstubAllEnvs();
});

/**
 * The root's middleware, loaded afresh, as a new server would load it, with
 * `POC_MAINTENANCE` set to `maintenance`, and in Isolation when `isolated`.
 */
async function rootMiddleware(maintenance: object, isolated = false) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(maintenance));
  vi.stubEnv("POC_ISOLATED", isolated ? "1" : "");
  vi.resetModules();
  return (await import("./root")).middleware;
}

/**
 * Runs `request` through `middleware`, then the route's loader or action,
 * which records that it ran.
 */
async function respond(
  middleware: Awaited<ReturnType<typeof rootMiddleware>>,
  request: Request,
) {
  const ran = vi.fn(() => new Response("the page"));
  const url = new URL(request.url);
  url.pathname = url.pathname.replace(/\.data$/, "");
  const context = new RouterContextProvider();
  const run = async (i: number): Promise<Response> => {
    if (i === middleware.length) return ran();
    const args = { request, url, context, params: {}, pattern: "/" };
    const answer = await middleware[i]!(
      args as unknown as Parameters<(typeof middleware)[number]>[0],
      () => run(i + 1),
    );
    return answer ?? run(i + 1);
  };
  return { response: await run(0), ran };
}

const page = (dest: string, path = "/entities") =>
  new Request(`http://entities.poc.localhost:5182${path}`, {
    headers: { "Sec-Fetch-Dest": dest },
  });

describe("Entities under Maintenance", () => {
  it.each([
    ["its own entry", { apps: { entities: { since, until } } }],
    ["the suite's entry", { suite: { since, until } }],
  ])(
    "shows the maintenance page with a 503 under %s",
    async (_, maintenance) => {
      const middleware = await rootMiddleware(maintenance);

      for (const dest of ["iframe", "document"]) {
        const { response, ran } = await respond(middleware, page(dest));

        expect(response.status, dest).toBe(503);
        expect(response.headers.get("Retry-After"), dest).toMatch(/^\d+$/);
        expect(await response.text(), dest).toMatch(/maintenance/i);
        expect(ran).not.toHaveBeenCalled();
      }
    },
  );

  it.each([
    ["its own entry", { apps: { entities: { since, until } } }],
    ["the suite's entry", { suite: { since, until } }],
  ])(
    "answers Home's server at /home with a marked 503 in place of the page under %s",
    async (_, maintenance) => {
      const middleware = await rootMiddleware(maintenance);

      const { response, ran } = await respond(
        middleware,
        new Request("http://entities.poc.localhost:5182/home"),
      );

      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
      expect(await response.json()).toEqual({
        error: "maintenance",
        maintenance: true,
      });
      expect(ran).not.toHaveBeenCalled();
    },
  );

  it("shows the maintenance page with a 503 in Isolation", async () => {
    const middleware = await rootMiddleware(
      { apps: { entities: { since } } },
      true,
    );

    const { response, ran } = await respond(middleware, page("document"));

    expect(response.status).toBe(503);
    expect(ran).not.toHaveBeenCalled();
  });

  // The maintenance step comes first, before Isolation would send a
  // request at another hostname to its own.
  it("answers at any hostname in Isolation, rather than redirecting first", async () => {
    vi.stubEnv("APP_URL", "http://entities.poc.localhost:5182");
    const middleware = await rootMiddleware(
      { apps: { entities: { since } } },
      true,
    );

    const { response, ran } = await respond(
      middleware,
      new Request("http://localhost:5182/entities", {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("Location")).toBeNull();
    expect(ran).not.toHaveBeenCalled();
  });

  it("shuts sign-in's own routes too", async () => {
    const middleware = await rootMiddleware({ suite: { since } });

    const { response } = await respond(
      middleware,
      page("document", "/auth/login"),
    );

    expect(response.status).toBe(503);
  });

  it("writes nothing: no action runs", async () => {
    const middleware = await rootMiddleware({ apps: { entities: { since } } });

    const { response, ran } = await respond(
      middleware,
      new Request("http://entities.poc.localhost:5182/entities/new", {
        method: "POST",
        headers: { "Sec-Fetch-Dest": "iframe" },
        body: new URLSearchParams({ legalName: "Acme Holdings Ltd" }),
      }),
    );

    expect(response.status).toBe(503);
    expect(ran).not.toHaveBeenCalled();
  });

  it("isn't shut while only another App is under Maintenance", async () => {
    const middleware = await rootMiddleware({ apps: { holidays: { since } } });

    const { response } = await respond(middleware, page("document"));

    expect(response.status).not.toBe(503);
  });
});
