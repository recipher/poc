import { UNSAFE_ErrorResponseImpl } from "react-router";

/* eslint-disable @typescript-eslint/no-explicit-any -- stub routes take any args */

interface WithResponseInit {
  data: unknown;
  init: { status?: number; statusText?: string } | null;
}

/** Whether `value` is what React Router's `data()` makes. */
const isData = (value: unknown): value is WithResponseInit =>
  value != null &&
  typeof value === "object" &&
  "type" in value &&
  value.type === "DataWithResponseInit";

/**
 * A route's `clientAction` as a route test's stub runs it, with `server`
 * standing in for the fetch to its server action. As over the network, a
 * `data()` the server returns arrives as what it holds, and one it throws as an
 * error response.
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
          const answer = await server(args);
          return isData(answer) ? answer.data : answer;
        } catch (error) {
          if (!isData(error)) throw error;
          throw new UNSAFE_ErrorResponseImpl(
            error.init?.status ?? 500,
            error.init?.statusText ?? "",
            error.data,
          );
        }
      },
    });
}
