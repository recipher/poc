import { describe, expect, it, vi } from "vitest";

import { frameAncestors, shellMiddleware } from "./app.server";

const env = { PLATFORM_URL: "https://platform.example" };

async function run(
  init: { dest?: string; method?: string },
  middlewareEnv: Record<string, string | undefined> = env,
) {
  const next = vi.fn(async () => new Response("app"));
  const request = new Request("https://worker.example/jobs/42", {
    method: init.method ?? "GET",
    headers: init.dest ? { "Sec-Fetch-Dest": init.dest } : {},
  });
  const middleware = shellMiddleware("worker", middlewareEnv);
  const response = await middleware(
    { request } as Parameters<typeof middleware>[0],
    next,
  );
  return { next, response: response as Response };
}

describe("shellMiddleware", () => {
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
    expect(html).toContain('"platformOrigin":"https://platform.example"');
    expect(html).toContain('"slug":"worker"');
  });

  it("lets framed loads, data requests and unknown destinations through", async () => {
    for (const dest of ["iframe", "empty", undefined]) {
      const { next, response } = await run({ dest });
      expect(next).toHaveBeenCalled();
      expect(await response.text()).toBe("app");
      expect(response.headers.get("Vary")).toBe("Sec-Fetch-Dest");
      expect(response.headers.get("Content-Security-Policy")).toBe(
        "frame-ancestors 'self' https://platform.example",
      );
    }
  });

  it("lets form posts through", async () => {
    const { next } = await run({ dest: "document", method: "POST" });

    expect(next).toHaveBeenCalled();
  });

  it("does nothing without a shell", async () => {
    const { next, response } = await run({ dest: "document" }, {});

    expect(next).toHaveBeenCalled();
    expect(response.headers.has("Content-Security-Policy")).toBe(false);
  });
});

describe("frameAncestors", () => {
  it("lists the sources allowed to frame the page", () => {
    expect(frameAncestors(["'self'", "https://a.example"])).toBe(
      "frame-ancestors 'self' https://a.example",
    );
  });
});
