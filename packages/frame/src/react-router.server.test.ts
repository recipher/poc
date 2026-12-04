import { describe, expect, it, vi } from "vitest";

import * as appServer from "./app.server";
import {
  frameLoader,
  frameMiddleware,
  isolationMiddleware,
} from "./react-router.server";

const shell = { env: { SHELL_URL: "https://shell.example" }, dev: true };
const isolated = {
  env: { POC_ISOLATED: "1", APP_URL: "http://worker.poc.localhost:5175" },
  dev: true,
};

type Middleware = ReturnType<typeof frameMiddleware>;

async function run(middleware: Middleware, url: string, dest?: string) {
  const next = vi.fn(async () => new Response("app"));
  const request = new Request(url, {
    headers: dest ? { "Sec-Fetch-Dest": dest } : {},
  });
  const response = (await middleware(
    { request } as Parameters<Middleware>[0],
    next,
  )) as Response;
  return { next, response };
}

describe("frameMiddleware", () => {
  const middleware = frameMiddleware({ slug: "worker", runtime: shell });

  it("answers with the core's response, without running the rest", async () => {
    const { next, response } = await run(
      middleware,
      "https://worker.example/jobs",
      "document",
    );

    expect(next).not.toHaveBeenCalled();
    expect(await response.text()).toContain('"slug":"worker"');
  });

  it("otherwise adds the core's headers to what the rest answers", async () => {
    const { next, response } = await run(
      middleware,
      "https://worker.example/jobs",
      "iframe",
    );

    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("app");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'self' https://shell.example",
    );
    expect(response.headers.get("Vary")).toBe("Sec-Fetch-Dest");
  });
});

describe("isolationMiddleware", () => {
  const middleware = isolationMiddleware(isolated);

  it("answers with the core's redirect, without running the rest", async () => {
    const { next, response } = await run(
      middleware,
      "http://localhost:5175/jobs",
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.headers.get("Location")).toBe(
      "http://worker.poc.localhost:5175/jobs",
    );
  });

  it("otherwise adds the core's headers to what the rest answers", async () => {
    const { next, response } = await run(
      middleware,
      "http://worker.poc.localhost:5175/jobs",
    );

    expect(next).toHaveBeenCalled();
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });
});

describe("frameLoader", () => {
  it("gives the root loader the core's data", () => {
    const data = frameLoader({ slug: "worker", runtime: shell });

    expect(data.shellOrigin).toBe("https://shell.example");
    expect(data.bridgeFallback).toContain("worker");
  });
});

describe("the old app.server entry", () => {
  it("exports the React Router adapter's middleware and loader", () => {
    expect(appServer).toEqual(
      expect.objectContaining({
        frameLoader,
        frameMiddleware,
        isolationMiddleware,
      }),
    );
  });
});
