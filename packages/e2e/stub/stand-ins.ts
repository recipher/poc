// The servers of the stand-ins for External Apps, Time (`time-app.ts`),
// Entities (`entities-app.ts`) and Files (`files-app.ts`), each at its App's address in the suite. They
// use `@poc/tools` and `@poc/auth`, whose modules Node can't load itself
// (they import without extensions, as the Apps' bundlers allow), so Vite
// loads them, as it does for an App's dev server.

import { createServer as createHttpServer } from "node:http";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

import {
  entitiesPort,
  entitiesUrl,
  filesPort,
  filesUrl,
  timePort,
  timeUrl,
} from "./config.ts";

const vite = await createServer({
  configFile: false,
  root: fileURLToPath(new URL("..", import.meta.url)),
  appType: "custom",
  logLevel: "warn",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

/** Serves the stand-in whose module is `file` on `port`, as at `url`. */
async function serve(file: string, port: number, url: string) {
  const { answer } = (await vite.ssrLoadModule(
    fileURLToPath(new URL(file, import.meta.url)),
  )) as { answer: (request: Request) => Promise<Response> };

  createHttpServer(async (incoming, outgoing) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(chunk as Buffer);
      const headers = new Headers();
      for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
        headers.append(
          incoming.rawHeaders[index],
          incoming.rawHeaders[index + 1],
        );
      }
      const method = incoming.method ?? "GET";
      const response = await answer(
        new Request(new URL(incoming.url ?? "/", url), {
          method,
          headers,
          ...(method !== "GET" &&
            method !== "HEAD" && { body: Buffer.concat(chunks) }),
        }),
      );
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error(`The stand-in at ${url} failed:`, error);
      outgoing.writeHead(500).end();
    }
  }).listen(port);
}

// Time last: the suite waits for its port alone (`timeReadyUrl`).
await serve("./entities-app.ts", entitiesPort, entitiesUrl);
await serve("./files-app.ts", filesPort, filesUrl);
await serve("./time-app.ts", timePort, timeUrl);
