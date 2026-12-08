// PROTOTYPE (wayfinder #318), throwaway: picks a Worker with an Account to
// stand in for "the only Worker this User sees".
import { redirect } from "react-router";

import { workerDataContext } from "../data/workers.server";

import type { Route } from "./+types/prototype-one-record-start";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { workers } = await context
    .get(workerDataContext)
    .searchWorkers("", { page: 1, size: 50 });
  const worker = workers.find((w) => w.accountId) ?? workers[0];
  if (!worker) throw new Response("Seed some Workers first", { status: 404 });
  return redirect(
    `/prototype/one-record/${worker.id}${new URL(request.url).search}`,
  );
}
