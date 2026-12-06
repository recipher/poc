// @vitest-environment node
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BridgeFallback,
  frameData,
  frameStep,
  impersonationHeader,
  isolationStep,
  nextRuntime,
  proxySteps,
  userHeader,
} from "./next.server";

const appSlugs = ["access", "worker"];
const shell = { env: { SHELL_URL: "https://shell.example" }, dev: false };

function request(url: string, dest?: string) {
  return new NextRequest(url, {
    headers: dest ? { "Sec-Fetch-Dest": dest } : {},
  });
}

/** Whether Next goes on to the route after the proxy (`NextResponse.next()`). */
function passedThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

/**
 * The request headers Next hands the route after the proxy: those it lists
 * in `x-middleware-override-headers`, which replace the browser's entirely.
 */
function forwarded(response: Response) {
  const names = response.headers.get("x-middleware-override-headers");
  return Object.fromEntries(
    (names ? names.split(",") : []).map((name) => [
      name,
      response.headers.get(`x-middleware-request-${name}`),
    ]),
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a proxy running the frame step", () => {
  const proxy = proxySteps(
    frameStep({ slug: "access", appSlugs, runtime: shell }),
  );

  it("answers a top-level page load with the Bridge", async () => {
    const response = await proxy(
      request("https://access.example/", "document"),
    );

    expect(passedThrough(response)).toBe(false);
    expect(await response.text()).toContain('"slug":"access"');
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });

  it("lets a framed load through to the page, framable by the Shell and its Bridge", async () => {
    const response = await proxy(
      request("https://access.example/users", "iframe"),
    );

    expect(passedThrough(response)).toBe(true);
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'self' https://shell.example",
    );
    expect(response.headers.get("Vary")).toBe("Sec-Fetch-Dest");
  });

  it("lets nothing frame Access without a Shell", async () => {
    const alone = proxySteps(
      frameStep({ slug: "access", appSlugs, runtime: { env: {}, dev: false } }),
    );

    const response = await alone(
      request("https://access.example/", "document"),
    );

    expect(passedThrough(response)).toBe(true);
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });
});

describe("a proxy running the isolation step first", () => {
  const isolatedRuntime = {
    env: {
      POC_ISOLATED: "1",
      APP_URL: "http://access.poc.localhost:5177",
      SHELL_URL: "https://shell.example",
    },
    dev: true,
  };
  const proxy = proxySteps(isolationStep(isolatedRuntime), () => ({
    response: new Response("sign in first", { status: 401 }),
  }));

  it("lets nothing frame an answer a later step gives, sign-in's included", async () => {
    const response = await proxy(
      new NextRequest("http://localhost:5177/", {
        headers: { Host: "access.poc.localhost:5177" },
      }),
    );

    expect(await response.text()).toBe("sign in first");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });

  it("sends a request at any other hostname to the same path at its own", async () => {
    const response = await proxy(
      new NextRequest("http://localhost:5177/users?q=bob", {
        headers: { Host: "localhost:5177" },
      }),
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(
      "http://access.poc.localhost:5177/users?q=bob",
    );
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });

  it("does nothing in Shell mode", async () => {
    const shellMode = proxySteps(isolationStep(shell));

    const response = await shellMode(
      new NextRequest("http://localhost:5177/", {
        headers: { Host: "localhost:5177" },
      }),
    );

    expect(passedThrough(response)).toBe(true);
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
  });

  it("ignores POC_ISOLATED in a production build", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("POC_ISOLATED", "1");
    vi.stubEnv("APP_URL", "http://access.poc.localhost:5177");
    const built = proxySteps(isolationStep());

    const response = await built(
      new NextRequest("http://localhost:5177/", {
        headers: { Host: "localhost:5177" },
      }),
    );

    expect(passedThrough(response)).toBe(true);
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
  });

  it("reads next dev's environment by default", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("POC_ISOLATED", "1");
    vi.stubEnv("APP_URL", "http://access.poc.localhost:5177");
    const dev = proxySteps(isolationStep());

    const response = await dev(
      new NextRequest("http://localhost:5177/", {
        headers: { Host: "localhost:5177" },
      }),
    );

    expect(response.headers.get("Location")).toBe(
      "http://access.poc.localhost:5177/",
    );
  });
});

describe("proxySteps", () => {
  it("runs its steps in order, keeping earlier steps' headers on a later answer", async () => {
    const proxy = proxySteps(
      () => ({ headers: new Headers({ "X-First": "1" }) }),
      () => ({ response: new Response("answered", { status: 418 }) }),
      () => {
        throw new Error("never runs");
      },
    );

    const response = await proxy(request("https://access.example/"));

    expect(response.status).toBe(418);
    expect(response.headers.get("X-First")).toBe("1");
  });

  // `next dev` gives the proxy its own hostname (`localhost`), not the one
  // the browser asked for.
  it("gives its steps the URL the browser asked for, from its Host header", async () => {
    const urls: string[] = [];
    const proxy = proxySteps((request) => {
      urls.push(request.url, request.nextUrl.href);
      return { headers: new Headers() };
    });

    await proxy(
      new NextRequest("http://localhost:5278/users?q=bob", {
        headers: { Host: "access.poc.localhost:5278" },
      }),
    );

    expect(urls).toEqual([
      "http://access.poc.localhost:5278/users?q=bob",
      "http://access.poc.localhost:5278/users?q=bob",
    ]);
  });

  it("makes a step's redirect to a path absolute, as Next requires", async () => {
    const proxy = proxySteps(() => ({
      response: new Response(null, {
        status: 302,
        headers: { Location: "/auth/login?returnTo=%2F" },
      }),
    }));

    const response = await proxy(
      new NextRequest("http://localhost:5278/", {
        headers: { Host: "access.poc.localhost:5278" },
      }),
    );

    expect(response.headers.get("Location")).toBe(
      "http://access.poc.localhost:5278/auth/login?returnTo=%2F",
    );
  });

  it("forwards the request headers a step sets to the route, in place of the browser's", async () => {
    const proxy = proxySteps(() => ({
      headers: new Headers(),
      requestHeaders: new Headers({ "X-Poc-User": "from-the-proxy" }),
    }));

    const response = await proxy(
      new NextRequest("https://access.example/", {
        headers: { "X-Poc-User": "forged", Accept: "text/html" },
      }),
    );

    expect(passedThrough(response)).toBe(true);
    expect(forwarded(response)).toEqual({
      accept: "text/html",
      "x-poc-user": "from-the-proxy",
    });
  });

  it("never forwards a User or Impersonation header the browser sent, whatever its steps do", async () => {
    const seen: (string | null)[] = [];
    const proxy = proxySteps((request) => {
      seen.push(
        request.headers.get(userHeader),
        request.headers.get(impersonationHeader),
      );
      return {};
    });

    const response = await proxy(
      new NextRequest("https://access.example/", {
        headers: {
          "X-Poc-User": "forged",
          "X-Poc-Impersonation": "forged",
          Accept: "text/html",
        },
      }),
    );

    expect(seen).toEqual([null, null]);
    expect(passedThrough(response)).toBe(true);
    expect(forwarded(response)).toEqual({ accept: "text/html" });
  });
});

describe("the request a proxy's steps see", () => {
  /** The URL each step is given, for a request with `headers`. */
  async function seenUrl(
    headers: Record<string, string>,
    url = "http://internal.example/users?q=a",
  ) {
    const seen: string[] = [];
    const proxy = proxySteps((request) => {
      seen.push(request.url);
      return {};
    });
    await proxy(new NextRequest(url, { headers }));
    return seen[0];
  }

  it("is at the host and protocol CloudFront forwards", async () => {
    expect(
      await seenUrl({
        "X-Forwarded-Host": "access.example",
        "X-Forwarded-Proto": "https,http",
      }),
    ).toBe("https://access.example/users?q=a");
  });

  it("is at the forwarded host's port, or none, whatever the request's", async () => {
    expect(
      await seenUrl(
        { "X-Forwarded-Host": "access.example" },
        "http://localhost:3000/users?q=a",
      ),
    ).toBe("http://access.example/users?q=a");
    expect(
      await seenUrl(
        { "X-Forwarded-Host": "access.poc.localhost:5177" },
        "http://localhost:3000/users?q=a",
      ),
    ).toBe("http://access.poc.localhost:5177/users?q=a");
  });

  it("keeps its protocol when the forwarded one isn't http or https", async () => {
    expect(
      await seenUrl({
        "X-Forwarded-Host": "access.example",
        "X-Forwarded-Proto": "ftp",
      }),
    ).toBe("http://access.example/users?q=a");
  });
});

describe("frameData", () => {
  it("gives the root layout the Shell's origin and the Bridge fallback", () => {
    const data = frameData({ slug: "access", appSlugs, runtime: shell });

    expect(data.shellOrigin).toBe("https://shell.example");
    expect(data.bridgeFallback).toContain('"slug":"access"');
  });
});

describe("nextRuntime", () => {
  it("is a dev server only under next dev", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(nextRuntime().dev).toBe(true);

    vi.stubEnv("NODE_ENV", "production");
    expect(nextRuntime().dev).toBe(false);
  });

  it("reads the server's environment as it is now", () => {
    vi.stubEnv("SHELL_URL", "https://later.example");

    expect(nextRuntime().env.SHELL_URL).toBe("https://later.example");
  });

  it("is what the frame step reads by default", async () => {
    vi.stubEnv("SHELL_URL", "https://shell.example");
    const proxy = proxySteps(frameStep({ slug: "access", appSlugs }));

    const response = await proxy(request("https://access.example/", "iframe"));

    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'self' https://shell.example",
    );
  });
});

describe("BridgeFallback", () => {
  it("renders the script it's given as it is", () => {
    const script = 'if (window.top === window.self) { "the <bridge>"; }';

    expect(renderToStaticMarkup(BridgeFallback({ script }))).toBe(
      `<script>${script}</script>`,
    );
  });

  it("renders nothing without a script", () => {
    expect(BridgeFallback({ script: undefined })).toBeNull();
  });
});
