// Serves the stand-in Time's one page (`unsaved-page.tsx`), which the Shell
// frames at `/time`: the App in the suite with something to lose.

import { fileURLToPath } from "node:url";

import { build } from "vite";

import { urls } from "./config.ts";

const scriptPath = "/unsaved.js";

async function bundle(): Promise<string> {
  const built = await build({
    configFile: false,
    // Not its warnings of each `"use client"` it drops.
    logLevel: "error",
    build: {
      write: false,
      rolldownOptions: {
        input: fileURLToPath(new URL("./unsaved-page.tsx", import.meta.url)),
      },
    },
  });
  const [output] = Array.isArray(built) ? built : [built];
  if (!output || !("output" in output)) throw new Error("Nothing was built.");
  return output.output[0].code;
}

const script = await bundle();

const page = `<!doctype html>
<html lang="en" data-shell-origin="${new URL(urls.shell).origin}">
  <head><title>Unsaved note</title></head>
  <body>
    <div id="root"></div>
    <script type="module" src="${scriptPath}"></script>
  </body>
</html>`;

/** `answer`, with the page and its script before it. */
export const withUnsavedPage =
  (answer: (request: Request) => Promise<Response>) =>
  async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET") return answer(request);
    if (pathname === "/") {
      return new Response(page, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    if (pathname === scriptPath) {
      return new Response(script, {
        headers: { "Content-Type": "text/javascript; charset=utf-8" },
      });
    }
    return answer(request);
  };
