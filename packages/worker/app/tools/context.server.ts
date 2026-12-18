import type { Asker } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import { type WorkerData, workerDataContext } from "../data/workers.server.ts";

/**
 * What Worker hands its Tools: its data, read as the request's User, and
 * their asker, the same two a loader takes from the request's context.
 */
export interface WorkerToolContext {
  workers: WorkerData;
  asker: Asker;
}

/** A request's {@link WorkerToolContext}, as the root's middleware left it. */
export function workerToolContext(
  context: Readonly<RouterContextProvider>,
): WorkerToolContext {
  return {
    workers: context.get(workerDataContext),
    asker: context.get(fgaContext),
  };
}
