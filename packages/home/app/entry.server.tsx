// React Router's own server entry, with a longer `streamTimeout`: its 5 s
// would cut off an App that's waking up (ADR 0108). Otherwise the same as
// `@react-router/dev`'s default, so compare the two when upgrading.
import { PassThrough } from "node:stream";

import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import { renderToPipeableStream } from "react-dom/server";
import { type EntryContext, ServerRouter } from "react-router";

import { answerTimeout } from "./lib/ask-app.server";

/**
 * How long React Router keeps a response open for what its loaders left
 * unfinished, in milliseconds, before it rejects the rest: long enough for
 * `askApp` to have given up first, and said so.
 */
export const streamTimeout = answerTimeout + 1000;

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
) {
  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, {
      status: responseStatusCode,
      headers: responseHeaders,
    });
  }

  return new Promise<Response>((resolve, reject) => {
    let status = responseStatusCode;
    let shellRendered = false;
    const userAgent = request.headers.get("User-Agent");
    // A bot gets the page whole.
    const ready =
      userAgent && isbot(userAgent)
        ? ("onAllReady" as const)
        : ("onShellReady" as const);

    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter context={routerContext} url={request.url} />,
      {
        [ready]() {
          shellRendered = true;
          const body = new PassThrough({
            final(callback) {
              clearTimeout(timer);
              callback();
            },
          });
          responseHeaders.set("Content-Type", "text/html");
          pipe(body);
          resolve(
            new Response(createReadableStreamFromReadable(body), {
              headers: responseHeaders,
              status,
            }),
          );
        },
        onShellError(error: unknown) {
          reject(error as Error);
        },
        onError(error: unknown) {
          status = 500;
          // One before then rejects, and React Router logs it.
          if (shellRendered) console.error(error);
        },
      },
    );
    // Later than `streamTimeout`, so what it rejects still reaches the page.
    const timer = setTimeout(abort, streamTimeout + 1000);
  });
}
