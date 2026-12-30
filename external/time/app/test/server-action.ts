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
