import type { Asker } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import { type WorkerData, workerDataContext } from "../data/workers.server.ts";

export interface WorkerToolContext {
  workers: WorkerData;
  asker: Asker;
}

export function workerToolContext(
  context: Readonly<RouterContextProvider>,
): WorkerToolContext {
  return {
    workers: context.get(workerDataContext),
    asker: context.get(fgaContext),
  };
}
