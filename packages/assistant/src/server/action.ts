import type { RouterContextProvider } from "react-router";

import type { Refusal, RefusalError } from "../index.ts";

/** What React Router hands one of the Assistant's actions. */
export type ActionArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
};

/** An action's refusal: `error` as its body, for the panel's notice. */
export function refusal(error: RefusalError, status: number): Response {
  return Response.json({ error } satisfies Refusal, { status });
}
