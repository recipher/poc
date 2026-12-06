import { UNSAFE_ErrorResponseImpl } from "react-router";

/* eslint-disable @typescript-eslint/no-explicit-any -- stub routes take any args */

/**
 * A route's `clientAction` as a route test's stub runs it, with `server`
 * standing in for the fetch to its server action. As over the network, a
 * `data()` the server throws arrives as an error response.
 */
export function withServer(
  clientAction: (args: any) => unknown,
  server: (args: any) => unknown,
) {
  return (args: any) =>
    clientAction({
      ...args,
      async serverAction() {
        try {
          return await server(args);
        } catch (error) {
          if (
            error != null &&
            typeof error === "object" &&
            "type" in error &&
            error.type === "DataWithResponseInit"
          ) {
            const thrown = error as unknown as {
              data: unknown;
              init: { status: number; statusText?: string } | null;
            };
            throw new UNSAFE_ErrorResponseImpl(
              thrown.init?.status ?? 500,
              thrown.init?.statusText ?? "",
              thrown.data,
            );
          }
          throw error;
        }
      },
    });
}

/**
 * `loader`, answering after a moment, as over the network. Otherwise a
 * navigation can load so quickly that the page leaving never sees it.
 */
export function overTheNetwork(loader: (args: any) => unknown) {
  return async (args: any) => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    return loader(args);
  };
}

/** A server action whose fetch fails, as when the network drops. */
export function networkFailure(): never {
  throw new TypeError("Failed to fetch");
}

/** A server action that fails, as an unexpected server error does. */
export function serverError(): never {
  throw new Error("Unexpected Server Error");
}
