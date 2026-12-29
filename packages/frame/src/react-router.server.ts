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

async function asMiddleware(step: Step, next: () => Promise<Response>) {
  return "response" in step
    ? step.response
    : withHeaders(await next(), step.headers);
}

/**
 * React Router runs root middleware only for paths some route matches, so the
 * App needs a catch-all route too.
 */
export function frameMiddleware(
  options: FrameOptions,
): MiddlewareFunction<Response> {
  return ({ request }, next) => asMiddleware(frameStep(request, options), next);
}

export function isolationMiddleware(
  runtime?: Runtime,
): MiddlewareFunction<Response> {
  return ({ request }, next) =>
    asMiddleware(isolationStep(request, runtime), next);
}

export function frameLoader(options: FrameOptions): FrameRootData {
  return frameData(options);
}
