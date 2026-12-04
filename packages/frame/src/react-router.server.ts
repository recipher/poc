import type { MiddlewareFunction } from "react-router";

import {
  frameData,
  type FrameOptions,
  type FrameRootData,
  frameStep,
  isolationStep,
  type Step,
  withHeaders,
} from "./core/frame.server";
import type { Runtime } from "./isolation.server";

export type { FrameOptions } from "./core/frame.server";

/** Runs a core step as middleware: answers, or adds headers to `next`'s. */
async function asMiddleware(step: Step, next: () => Promise<Response>) {
  return "response" in step
    ? step.response
    : withHeaders(await next(), step.headers);
}

/**
 * For an App's root route, so the App lives inside the Shell at the Shell
 * URL and its Own URL: the core's `frameStep`. A top-level page load gets
 * the Bridge before any loader runs; everything else is framable only by the
 * Shell and the App's own Bridge, or by nothing without a Shell or in
 * Isolation.
 *
 * React Router runs root middleware only for paths some route matches, so the
 * App needs a catch-all route too.
 */
export function frameMiddleware(
  options: FrameOptions,
): MiddlewareFunction<Response> {
  return ({ request }, next) => asMiddleware(frameStep(request, options), next);
}

/**
 * First in an App's root middleware, before the auth middleware: the core's
 * `isolationStep`. In Isolation, lets nothing frame any response, including
 * the sign-in pages and redirects the auth middleware answers with before
 * {@link frameMiddleware} runs, and sends a request at any hostname but
 * `APP_URL`'s to the same path there. In Shell mode it does nothing.
 *
 * `runtime` stands in for this server's environment in unit tests.
 */
export function isolationMiddleware(
  runtime?: Runtime,
): MiddlewareFunction<Response> {
  return ({ request }, next) =>
    asMiddleware(isolationStep(request, runtime), next);
}

/**
 * For an App's root loader, spread into what it returns:
 * `return { ...frameLoader(frame), … }`. Gives `useShellReport` and
 * `useShellTheme` the Shell's origin, and `BridgeFallback` its script, built
 * on the server only so the browser hydrates the very same string.
 */
export function frameLoader(options: FrameOptions): FrameRootData {
  return frameData(options);
}
