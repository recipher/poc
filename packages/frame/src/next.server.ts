/**
 * `@poc/frame`'s Next.js adapter, on the server (ADR 0009): the core's steps
 * run in an App's `proxy.ts`, and what its root layout needs from them.
 */
import { NextRequest, NextResponse } from "next/server";
import { createElement } from "react";

import * as core from "./core/frame.server";
import type { FrameOptions, FrameRootData } from "./core/frame.server";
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

/**
 * What one step of an App's proxy decides, like the core's `Step`: answer
 * the request with `response`, or let it through with the `headers` to add
 * to its response and the `requestHeaders` to set on the request as the
 * route receives it (such as sign-in's User).
 */
export type ProxyResult =
  { response: Response } | { headers?: Headers; requestHeaders?: Headers };

/** One step of an App's proxy: answers the request, or adds headers. */
export type ProxyStep = (
  request: NextRequest,
) => ProxyResult | Promise<ProxyResult>;

/**
 * The request header in which a proxy step (`@poc/auth`'s sign-in) hands the
 * route the User. Only a step may set it: {@link proxySteps} drops any the
 * browser sent before its steps run.
 */
export const userHeader = "x-poc-user";

/**
 * The request header in which `@poc/auth`'s sign-in hands the route the
 * page's Impersonation (ADR 0015), for the Shell header. Like {@link userHeader},
 * only a step may set it.
 */
export const impersonationHeader = "x-poc-impersonation";

/**
 * `request`, at the URL the browser asked for, without a User or
 * Impersonation header. Under
 * `next dev`, the proxy sees the server's own hostname (`localhost`); behind
 * CloudFront, the function's. The hostname the browser used is in
 * `X-Forwarded-Host` (which CloudFront and `next dev` set) or `Host`. A step
 * needs it: sign-in comes back to the page, and Isolation redirects from any
 * other hostname.
 */
function asAsked(request: NextRequest): NextRequest {
  const headers = new Headers(request.headers);
  headers.delete(userHeader);
  headers.delete(impersonationHeader);
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  const proto = headers.get("x-forwarded-proto")?.split(",")[0];
  const url = new URL(request.url);
  if (host) {
    // Its port too, or none: setting `host` alone keeps the request's port.
    const asked = new URL(`http://${host}`);
    url.hostname = asked.hostname;
    url.port = asked.port;
  }
  if (host && (proto === "http" || proto === "https")) {
    url.protocol = `${proto}:`;
  }
  // No body: a step reads only the method, URL and headers.
  return new NextRequest(url, { method: request.method, headers });
}

/**
 * A step's answer, its headers made changeable (`Response.redirect`'s
 * aren't), and a redirect to a path made absolute: Next refuses a relative
 * `Location` from a proxy.
 */
function answer(response: Response, url: string) {
  const headers = new Headers(response.headers);
  const location = headers.get("Location");
  if (location) headers.set("Location", new URL(location, url).href);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * An App's proxy (`proxy.ts`'s `proxy`), running `steps` in order on the
 * request as the browser asked for it: the first step to answer does, and
 * otherwise the request goes on to its page or route handler, with the
 * request headers the steps set in place of the browser's copies. Either way
 * the response gets every header the steps before it added.
 *
 * A User or Impersonation header ({@link userHeader},
 * {@link impersonationHeader}) the browser sent never reaches a step
 * or the route, whichever steps run, in whatever order.
 */
export function proxySteps(...steps: ProxyStep[]) {
  return async (incoming: NextRequest): Promise<Response> => {
    const request = asAsked(incoming);
    // Collects the headers as each step would add them to a response.
    const added = new Response();
    const forwarded = new Headers(request.headers);
    for (const step of steps) {
      const result = await step(request);
      if ("response" in result) {
        return core.withHeaders(
          answer(result.response, request.url),
          added.headers,
        );
      }
      if (result.headers) core.withHeaders(added, result.headers);
      result.requestHeaders?.forEach((value, name) => {
        forwarded.set(name, value);
      });
    }
    // Always overriding: Next then forwards only these, so nothing the
    // browser sent survives under a name a step set.
    return core.withHeaders(
      NextResponse.next({ request: { headers: forwarded } }),
      added.headers,
    );
  };
}

/**
 * The core's `isolationStep`, first in an App's proxy, before sign-in, reading
 * {@link nextRuntime} unless `runtime` stands in for it. In Isolation
 * (ADR 0006), lets nothing frame any response, including the sign-in pages
 * and redirects that answer before {@link frameStep} runs, and sends a
 * request at any hostname but `APP_URL`'s to the same path there. In Shell
 * mode, and always in a production build, it does nothing.
 */
export function isolationStep(runtime?: Runtime): ProxyStep {
  return (request) => core.isolationStep(request, runtime ?? nextRuntime());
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
