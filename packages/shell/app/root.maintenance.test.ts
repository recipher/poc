import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

// The Shell under the suite's Maintenance (ADR 0048): its root's middleware,
// run as React Router runs it, answers every request before sign-in, a
// beacon of Page views included, so no loader or action runs.

vi.mock("sst", () => ({
  Resource: Object.fromEntries(
    [
      "Home",
      "Worker",
      "Account",
      "Holidays",
      "Entities",
      "Time",
      "Track",
      "Files",
      "Access",
      "Service",
      "Inbox",
      "Settings",
      "Payroll",
      "Expenses",
    ].map((name) => [
      name,
      { url: `https://poc-${name.toLowerCase()}.example` },
    ]),
  ),
}));

const since = "2026-12-10T09:00:00Z";

afterEach(() => {
  vi.unstubAllEnvs();
});

/**
 * The root's middleware, loaded afresh, as a new server would load it, with
 * `POC_MAINTENANCE` set to `maintenance`.
 */
async function rootMiddleware(maintenance: object) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(maintenance));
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
  const ran = vi.fn(() => new Response(null, { status: 204 }));
  const url = new URL(request.url);
  const context = new RouterContextProvider();
  const run = async (i: number): Promise<Response> => {
    if (i === middleware.length) return ran();
    const args = { request, url, context, params: {}, pattern: "/" };
    const answer = await middleware[i]!(
      args as unknown as Parameters<(typeof middleware)[number]>[0],
      () => run(i + 1),
    );
    return (answer as Response | undefined) ?? run(i + 1);
  };
  return { response: await run(0), ran };
}

/** A beacon of Page views, signed out, as `navigator.sendBeacon` sends it. */
const beacon = () =>
  new Request("https://poc.example/page-views", {
    method: "POST",
    body: "[]",
  });

describe("the Shell under the suite's Maintenance", () => {
  it("answers a beacon of Page views with the maintenance page, rather than letting it on", async () => {
    const middleware = await rootMiddleware({ suite: { since } });

    const { response, ran } = await respond(middleware, beacon());

    expect(response.status).toBe(503);
    expect(await response.text()).toMatch(/under Maintenance/);
    expect(ran).not.toHaveBeenCalled();
  });

  it("answers a page with the maintenance page", async () => {
    const middleware = await rootMiddleware({ suite: { since } });

    const { response, ran } = await respond(
      middleware,
      new Request("https://poc.example/worker"),
    );

    expect(response.status).toBe(503);
    expect(ran).not.toHaveBeenCalled();
  });

  it("answers the poll for what's planned with the maintenance page", async () => {
    const middleware = await rootMiddleware({ suite: { since } });

    const { response, ran } = await respond(
      middleware,
      new Request("https://poc.example/planned-maintenance", {
        headers: { "Sec-Fetch-Dest": "empty" },
      }),
    );

    expect(response.status).toBe(503);
    expect(ran).not.toHaveBeenCalled();
  });

  it("lets a signed-out beacon on while only an App is under Maintenance", async () => {
    const middleware = await rootMiddleware({ apps: { worker: { since } } });

    const { response, ran } = await respond(middleware, beacon());

    expect(response.status).toBe(204);
    expect(ran).toHaveBeenCalledOnce();
  });
});
