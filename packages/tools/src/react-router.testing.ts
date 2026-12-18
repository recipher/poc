// `@poc/tools/react-router.testing`: an App's server as React Router's
// framework mode runs it, for each App's route test of its tool endpoints.

import {
  createRequestHandler,
  data,
  type MiddlewareFunction,
  type ServerBuild,
} from "react-router";

type RouteModule = NonNullable<ServerBuild["routes"][string]>["module"];

/**
 * An App's server, for a route test: its root, with its `middleware` and
 * `loader`, over its two tool endpoints and a route that takes every other
 * path for a page not found, as an App's `routes.ts` has them. Unlike a static handler's `queryRoute`, it
 * takes a request the way the built server does, so a path that is no tool
 * endpoint's gets the root's loader run, and a path ending `.data` is read
 * as a page's data request.
 *
 * A page is answered as JSON, `{ loaderData }`, in place of its HTML.
 */
export function appServer({
  middleware,
  loader,
  list,
  run,
}: {
  middleware: readonly unknown[];
  loader: RouteModule["loader"];
  list: RouteModule["loader"];
  run: RouteModule["action"];
}): (request: Request) => Promise<Response> {
  const page = () => null;
  const build: ServerBuild = {
    entry: {
      module: {
        default: (_request, status, headers, { staticHandlerContext }) =>
          Response.json(
            { loaderData: staticHandlerContext.loaderData },
            { status, headers },
          ),
        // Otherwise a loader's or middleware's own failure is only a 500.
        handleError: (error) => console.error(error),
      },
    },
    routes: {
      root: {
        id: "root",
        path: "",
        module: {
          default: page,
          middleware: middleware as MiddlewareFunction<Response>[],
          loader,
        },
      },
      tools: {
        id: "tools",
        parentId: "root",
        path: "tools",
        // A resource route: a module with no component.
        module: { loader: list } as RouteModule,
      },
      tool: {
        id: "tool",
        parentId: "root",
        path: "tools/:name",
        module: { action: run } as RouteModule,
      },
      page: {
        id: "page",
        parentId: "root",
        path: "*",
        module: {
          default: page,
          // As an App's `not-found` route.
          loader: () => {
            throw data(null, { status: 404 });
          },
        },
      },
    },
    assets: {
      entry: { imports: [], module: "" },
      routes: {},
      url: "",
      version: "",
    },
    publicPath: "/",
    assetsBuildDirectory: "",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "initial", manifestPath: "/__manifest" },
  };
  // "test": the errors go to `handleError` alone.
  const handle = createRequestHandler(build, "test");
  return (request) => handle(request);
}
