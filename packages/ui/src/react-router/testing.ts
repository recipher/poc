import { data, UNSAFE_ErrorResponseImpl } from "react-router";

/* eslint-disable @typescript-eslint/no-explicit-any -- stub routes take any args */

type WithResponseInit = ReturnType<typeof data<unknown>>;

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
 * error response. React Router gives the server's status to what the
 * `clientAction` then returns, so the page doesn't load again after a refusal
 * (4xx), and nor does it here.
 */
export function withServer(
  clientAction: (args: any) => unknown,
  server: (args: any) => unknown,
) {
  return async (args: any) => {
    let status: number | undefined;
    const result = await clientAction({
      ...args,
      async serverAction() {
        try {
          const answer = await server(args);
          if (!isData(answer)) return answer;
          status = answer.init?.status;
          return answer.data;
        } catch (error) {
          if (!isData(error)) throw error;
          status = error.init?.status ?? 500;
          throw new UNSAFE_ErrorResponseImpl(
            status,
            error.init?.statusText ?? "",
            error.data,
          );
        }
      },
    });
    return status === undefined || result instanceof Response || isData(result)
      ? result
      : data(result, status);
  };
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

/** A server action that refuses the User, as FGA's check does. */
export function notPermitted(): never {
  throw data(null, { status: 403 });
}
