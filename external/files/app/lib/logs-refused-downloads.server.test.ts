// @vitest-environment node
import { userContext } from "@poc/auth/react-router.server";
import {
  createRequestHandler,
  data,
  type MiddlewareFunction,
  RouterContextProvider,
  type ServerBuild,
} from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { downloadPath } from "./downloads";
import { logsRefusedDownloads } from "./logs-refused-downloads.server";

const fileId = "01KX0000000000000000000000";

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * What React Router's own server answers to a POST to `path`, and what it
 * logs, when the App gate after this middleware answers with `status`.
 */
async function askFor(path: string, status: number) {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  const gate: MiddlewareFunction<Response> = async (_, next) => {
    if (status !== 200) throw data(null, { status });
    return next();
  };
  const handler = createRequestHandler(
    {
      entry: { module: { default: () => new Response("a page") } },
      routes: {
        root: {
          id: "root",
          path: "",
          module: { middleware: [logsRefusedDownloads(), gate] },
        },
        action: {
          id: "action",
          parentId: "root",
          path: "*",
          module: { action: () => Response.json({}) },
        },
      },
      assets: { routes: {}, entry: {}, url: "", version: "" },
      future: {},
      ssr: true,
      basename: "/",
      publicPath: "/",
      prerender: [],
      routeDiscovery: { mode: "initial", manifestPath: "/__manifest" },
    } as unknown as ServerBuild,
    "production",
  );
  const context = new RouterContextProvider();
  context.set(userContext, {
    id: "auth0|olivia",
    name: "Olivia Marsh",
    email: "olivia@example.com",
  });
  const response = await handler(
    new Request(`https://files.test${path}`, { method: "POST" }),
    context,
  );
  return { status: response.status, logged: log.mock.calls.flat() };
}

it("logs a file the App gate refuses, by ids alone", async () => {
  expect(await askFor(downloadPath(fileId), 403)).toEqual({
    status: 403,
    logged: [
      `Refused a Download of file ${fileId} to User auth0|olivia: notPermitted`,
    ],
  });
});

it.each([
  ["a file the gate lets through", downloadPath(fileId), 200],
  ["FGA's silence, which is no refusal", downloadPath(fileId), 503],
  ["what isn't a file's id", downloadPath("not-an-id"), 403],
  ["another page refused", "/transfers/new", 403],
])("doesn't log %s", async (_, path, status) => {
  expect(await askFor(path, status)).toEqual({ status, logged: [] });
});
