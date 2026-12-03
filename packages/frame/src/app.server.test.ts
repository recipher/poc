import { describe, expect, it, vi } from "vitest";

import { frameLoader, frameMiddleware } from "./app.server";

const env = { SHELL_URL: "https://shell.example" };
const signOutUrl = "https://auth.example/oidc/logout?client_id=shell";

async function run(
  init: { dest?: string; method?: string; path?: string },
  middlewareEnv: Record<string, string | undefined> = env,
) {
  const next = vi.fn(async () => new Response("app"));
  const url = `https://worker.example${init.path ?? "/jobs/42"}`;
  const request = new Request(url, {
    method: init.method ?? "GET",
    headers: init.dest ? { "Sec-Fetch-Dest": init.dest } : {},
  });
  const middleware = frameMiddleware("worker", { signOutUrl }, middlewareEnv);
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

describe("frameLoader", () => {
  it("gives the app the shell's origin", () => {
    vi.stubEnv("SHELL_URL", "https://shell.example/some/path");

    expect(frameLoader()).toEqual({
      shellOrigin: "https://shell.example",
    });
    vi.unstubAllEnvs();
  });

  it("gives the bridge fallback where to finish a sign-out", () => {
    vi.stubEnv("SHELL_URL", "https://shell.example");

    expect(frameLoader({ signOutUrl })).toEqual({
      shellOrigin: "https://shell.example",
      signOutUrl,
    });
    vi.unstubAllEnvs();
  });
});
