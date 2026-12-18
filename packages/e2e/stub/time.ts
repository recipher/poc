// The stand-in Time's server (`time-app.ts`), at Time's address in the
// suite. Its tool endpoints are the real ones, from `@poc/tools` and
// `@poc/auth`, whose modules Node can't load itself (they import without
// extensions, as the Apps' bundlers allow), so Vite loads them, as it does
// for an App's dev server.

import { createServer as createHttpServer } from "node:http";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

import { timePort, timeUrl } from "./config.ts";

const vite = await createServer({
  configFile: false,
  root: fileURLToPath(new URL("..", import.meta.url)),
  appType: "custom",
  logLevel: "warn",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const { answer } = (await vite.ssrLoadModule(
  fileURLToPath(new URL("./time-app.ts", import.meta.url)),
)) as typeof import("./time-app.ts");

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
      new Request(new URL(incoming.url ?? "/", timeUrl), {
        method,
        headers,
        ...(method !== "GET" &&
          method !== "HEAD" && { body: Buffer.concat(chunks) }),
      }),
    );
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error("The stand-in Time failed:", error);
    outgoing.writeHead(500).end();
  }
}).listen(timePort);
