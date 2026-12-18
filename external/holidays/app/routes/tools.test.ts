// @vitest-environment node
import { credentialHeader } from "@poc/tools";
import {
  createStaticHandler,
  type MiddlewareFunction,
  RouterContextProvider,
} from "react-router";
import { describe, expect, it, vi } from "vitest";

import { middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";

/** A request to Holidays' two tool endpoints, behind its root's middleware. */
async function ask(path: string, init: RequestInit = {}) {
  const handler = createStaticHandler([
    {
      id: "root",
      path: "/",
      middleware: middleware as MiddlewareFunction[],
      children: [
        { id: "tools", path: "tools", loader },
        { id: "tool", path: "tools/:name", action },
      ],
    },
  ]);
  const request = new Request(`https://holidays.test${path}`, init);
  const response = (await handler.queryRoute(request, {
    requestContext: new RouterContextProvider(),
    generateMiddlewareResponse: async (queryRoute) =>
      (await queryRoute(request)) as Response,
  })) as Response;
  return { status: response.status, body: await response.json() };
}

const endpoints: [string, string, RequestInit][] = [
  ["the listing endpoint", "/tools", {}],
  [
    "the running endpoint",
    "/tools/find_holidays",
    {
      method: "POST",
      body: JSON.stringify({ input: { country: "CO", from: "2026-12-18" } }),
    },
  ],
  // As the router matches them: in any case, and percent-decoded.
  ["the listing endpoint in another case", "/Tools", {}],
  ["the listing endpoint, percent-encoded", "/%74ools", {}],
  [
    "the running endpoint in another case",
    "/TOOLS/find_holidays",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
];

describe.each(endpoints)("Holidays' Tools: %s", (_, path, init) => {
  it("refuses a request without the credential, a Session cookie or not, with no redirect to sign in", async () => {
    expect(await ask(path, init)).toEqual({
      status: 401,
      body: { error: "credential" },
    });
    expect(
      await ask(path, {
        ...init,
        headers: { Cookie: "poc_holidays=a-session; poc_holidays.0=its-chunk" },
      }),
    ).toEqual({ status: 401, body: { error: "credential" } });
  });

  it("refuses every credential while Holidays has no key to check one with", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await ask(path, { ...init, headers: { [credentialHeader]: "a.b.c" } }),
    ).toEqual({ status: 503, body: { error: "unavailable" } });
    expect(warn).toHaveBeenCalledWith(
      "holidays's Tools refused a credential: not-configured.",
    );
  });
});
