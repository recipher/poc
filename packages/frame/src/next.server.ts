/**
 * `@poc/frame`'s Next.js adapter, on the server (ADR 0009): the core's steps
 * run in an App's `proxy.ts`, and what its root layout needs from them.
 */
import { NextResponse, type NextRequest } from "next/server";
import { createElement } from "react";

import * as core from "./core/frame.server";
import type { FrameOptions, FrameRootData, Step } from "./core/frame.server";
import type { Runtime } from "./isolation.server";

export type { FrameOptions, FrameRootData, Step } from "./core/frame.server";

/**
 * This server's {@link Runtime} under Next: its environment as it is now,
 * and whether it's `next dev`. Next inlines `NODE_ENV` when it builds, so a
 * production build is never a dev server, whatever its environment says.
 * (Vite's `import.meta.env.DEV`, which `currentRuntime` reads, doesn't exist
 * under Next.)
 */
export function nextRuntime(): Runtime {
  return { env: process.env, dev: process.env.NODE_ENV === "development" };
}

/** `options`, reading {@link nextRuntime} unless a test stands in for it. */
function withRuntime(options: FrameOptions): FrameOptions {
  return { ...options, runtime: options.runtime ?? nextRuntime() };
}

/** One step of an App's proxy: answers the request, or adds headers. */
export type ProxyStep = (request: NextRequest) => Step | Promise<Step>;

/**
 * An App's proxy (`proxy.ts`'s `proxy`), running `steps` in order: the first
 * step to answer does, and otherwise the request goes on to its page or
 * route handler. Either way the response gets every header the steps before
 * it added.
 */
export function proxySteps(...steps: ProxyStep[]) {
  return async (request: NextRequest): Promise<Response> => {
    // Collects the headers as each step would add them to a response.
    const added = new Response();
    for (const step of steps) {
      const result = await step(request);
      if ("response" in result) {
        return core.withHeaders(result.response, added.headers);
      }
      core.withHeaders(added, result.headers);
    }
    return core.withHeaders(NextResponse.next(), added.headers);
  };
}

/**
 * The core's `frameStep`, for an App's proxy, reading {@link nextRuntime}
 * unless `options` stands in for it: a top-level page load gets the Bridge,
 * and everything else is framable only by the Shell and the App's own
 * Bridge, or by nothing without a Shell or in Isolation.
 *
 * The proxy runs for every path, so the App needs no catch-all route.
 */
export function frameStep(options: FrameOptions): ProxyStep {
  return (request) => core.frameStep(request, withRuntime(options));
}

/**
 * For the App's root layout, a server component: the Shell's origin for
 * `useShellReport` and `useShellTheme` (`@poc/frame/next`), and the script
 * for {@link BridgeFallback}.
 */
export function frameData(options: FrameOptions): FrameRootData {
  return core.frameData(withRuntime(options));
}

/**
 * For the App's root layout's `<head>`, straight after its meta tags, with
 * {@link frameData}'s script: the client-side fallback that turns a top-level
 * load into the Bridge. A server component, so the browser hydrates the very
 * script the server built; React warns about a script a client component
 * creates. Renders nothing without a Shell.
 */
export function BridgeFallback({ script }: { script: string | undefined }) {
  if (!script) return null;
  return createElement("script", {
    dangerouslySetInnerHTML: { __html: script },
  });
}
