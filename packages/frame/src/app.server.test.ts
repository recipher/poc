import { describe, expect, it, vi } from "vitest";

import {
  frameLoader,
  frameMiddleware,
  isolationMiddleware,
} from "./app.server";
import { bridgeFallbackScript } from "./bridge";

const env = { SHELL_URL: "https://shell.example" };
type Env = Record<string, string | undefined>;
const signOutUrl = "https://auth.example/oidc/logout?client_id=shell";

async function run(
  init: { dest?: string; method?: string; path?: string },
  middlewareEnv: Env = env,
  dev = true,
) {
  const next = vi.fn(async () => new Response("app"));
  const url = `https://worker.example${init.path ?? "/jobs/42"}`;
  const request = new Request(url, {
    method: init.method ?? "GET",
    headers: init.dest ? { "Sec-Fetch-Dest": init.dest } : {},
  });
  const middleware = frameMiddleware({
    slug: "worker",
    signOutUrl,
    runtime: { env: middlewareEnv, dev },
  });
  const response = await middleware(
    { request } as Parameters<typeof middleware>[0],
    next,
  );
  return { next, response: response as Response };
}

describe("frameMiddleware", () => {
  it("answers a top-level page load with the bridge", async () => {
    const { next, response } = await run({ dest: "document" });

    expect(next).not.toHaveBeenCalled();
    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Vary")).toBe("Sec-Fetch-Dest");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
    const html = await response.text();
    expect(html).toContain('"shellOrigin":"https://shell.example"');
    expect(html).toContain('"slug":"worker"');
    // So the bridge can finish an abandoned sign-out.
    expect(html).toContain(`"signOutUrl":${JSON.stringify(signOutUrl)}`);
  });

  it("lets framed loads, data requests and unknown destinations through", async () => {
    for (const dest of ["iframe", "empty", undefined]) {
      const { next, response } = await run({ dest });
      expect(next).toHaveBeenCalled();
      expect(await response.text()).toBe("app");
      expect(response.headers.get("Vary")).toBe("Sec-Fetch-Dest");
      expect(response.headers.get("Content-Security-Policy")).toBe(
        "frame-ancestors 'self' https://shell.example",
      );
    }
  });

  it("lets form posts through", async () => {
    const { next } = await run({ dest: "document", method: "POST" });

    expect(next).toHaveBeenCalled();
  });

  it("never answers sign-in's own pages with the bridge, but keeps them framable by the shell", async () => {
    for (const path of ["/auth/login?returnTo=%2F", "/auth/callback?code=x"]) {
      const { next, response } = await run({ dest: "document", path });

      expect(next).toHaveBeenCalled();
      expect(await response.text()).toBe("app");
      expect(response.headers.get("Content-Security-Policy")).toBe(
        "frame-ancestors 'self' https://shell.example",
      );
    }
  });

  it("without a shell, sends no bridge and lets nothing frame the app", async () => {
    const { next, response } = await run({ dest: "document" }, {});

    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("app");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });
});

describe("frameMiddleware in Isolation", () => {
  const isolated = { ...env, POC_ISOLATED: "1" };

  it("answers a top-level page load with the app, not the bridge, and lets nothing frame it", async () => {
    const { next, response } = await run({ dest: "document" }, isolated);

    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("app");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });

  it("lets nothing frame any response, sign-in's own pages included", async () => {
    const requests = [
      { dest: "iframe" },
      { dest: "empty" },
      { dest: "document", method: "POST" },
      { dest: "document", path: "/auth/login?returnTo=%2F" },
      { dest: "iframe", path: "/auth/callback?code=x" },
    ];
    for (const init of requests) {
      const { next, response } = await run(init, isolated);

      expect(next).toHaveBeenCalled();
      expect(response.headers.get("Content-Security-Policy")).toBe(
        "frame-ancestors 'none'",
      );
    }
  });

  it("is ignored outside a dev server", async () => {
    const { next, response } = await run({ dest: "document" }, isolated, false);

    expect(next).not.toHaveBeenCalled();
    expect(await response.text()).toContain('"slug":"worker"');
  });

  it("is off unless POC_ISOLATED is 1", async () => {
    const { next } = await run({ dest: "document" }, env);

    expect(next).not.toHaveBeenCalled();
  });
});

describe("isolationMiddleware", () => {
  async function runFirst(middlewareEnv: Env, dev = true) {
    // Stands in for the auth middleware's own sign-in page, which answers
    // before frameMiddleware runs.
    const next = vi.fn(async () => new Response("sign in"));
    const middleware = isolationMiddleware({ env: middlewareEnv, dev });
    const request = new Request("https://worker.example/", {
      headers: { "Sec-Fetch-Dest": "document" },
    });
    const response = (await middleware(
      { request } as Parameters<typeof middleware>[0],
      next,
    )) as Response;
    return { next, response };
  }

  it("in Isolation, lets nothing frame what the middleware after it answers", async () => {
    const { next, response } = await runFirst({ ...env, POC_ISOLATED: "1" });

    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("sign in");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });

  it("does nothing inside the shell, or outside a dev server", async () => {
    for (const [middlewareEnv, dev] of [
      [env, true],
      [{ ...env, POC_ISOLATED: "1" }, false],
    ] as const) {
      const { next, response } = await runFirst(middlewareEnv, dev);

      expect(next).toHaveBeenCalled();
      expect(response.headers.get("Content-Security-Policy")).toBeNull();
    }
  });

  it("in Isolation, sends a load at any other hostname, such as the dev server's localhost, to the same path at its own URL", async () => {
    // Sign-in's cookies belong to one hostname, and Auth0 calls back to
    // APP_URL's: started anywhere else, the callback finds no transaction.
    const next = vi.fn(async () => new Response("app"));
    const middleware = isolationMiddleware({
      env: { POC_ISOLATED: "1", APP_URL: "http://worker.poc.localhost:5175" },
      dev: true,
    });
    const request = new Request("http://localhost:5175/jobs/42?tab=notes");
    const response = (await middleware(
      { request } as Parameters<typeof middleware>[0],
      next,
    )) as Response;

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(
      "http://worker.poc.localhost:5175/jobs/42?tab=notes",
    );
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });

  it("in Isolation, serves a load at its own URL's hostname", async () => {
    const next = vi.fn(async () => new Response("app"));
    const middleware = isolationMiddleware({
      env: { POC_ISOLATED: "1", APP_URL: "http://worker.poc.localhost:5175" },
      dev: true,
    });
    const request = new Request("http://worker.poc.localhost:5175/jobs/42");
    const response = (await middleware(
      { request } as Parameters<typeof middleware>[0],
      next,
    )) as Response;

    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("app");
  });
});

describe("frameLoader", () => {
  it("gives the app the shell's origin, and the bridge fallback's script", () => {
    const data = frameLoader({
      slug: "worker",
      signOutUrl,
      runtime: {
        env: { SHELL_URL: "https://shell.example/some/path" },
        dev: true,
      },
    });

    expect(data.shellOrigin).toBe("https://shell.example");
    // Built here, on the server only, so the browser hydrates the very same
    // string rather than serialising the bridge its own way.
    expect(data.bridgeFallback).toBe(
      bridgeFallbackScript({
        shellOrigin: "https://shell.example",
        slug: "worker",
        signOutUrl,
      }),
    );
  });

  it("reads the shell's URL from the environment by default", () => {
    vi.stubEnv("SHELL_URL", "https://shell.example");

    expect(frameLoader({ slug: "worker" }).shellOrigin).toBe(
      "https://shell.example",
    );
    vi.unstubAllEnvs();
  });

  it("gives no fallback without a shell", () => {
    expect(
      frameLoader({ slug: "worker", runtime: { env: {}, dev: true } }),
    ).toEqual({ shellOrigin: undefined });
  });

  it("in Isolation, gives no shell and no fallback", () => {
    expect(
      frameLoader({
        slug: "worker",
        signOutUrl,
        runtime: { env: { ...env, POC_ISOLATED: "1" }, dev: true },
      }),
    ).toEqual({ shellOrigin: undefined });
  });

  it("ignores Isolation outside a dev server", () => {
    const data = frameLoader({
      slug: "worker",
      runtime: { env: { ...env, POC_ISOLATED: "1" }, dev: false },
    });

    expect(data.shellOrigin).toBe("https://shell.example");
    expect(data.bridgeFallback).toBeDefined();
  });
});
