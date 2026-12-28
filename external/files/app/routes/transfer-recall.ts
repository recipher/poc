import { data } from "react-router";
import { z } from "zod";

import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { type RecallAnswer, recallRequestSchema } from "../lib/recalling";

import type { Route } from "./+types/transfer-recall";

/** `POST /transfers/:transferId/recall`: takes it back, or says why not. */
export async function action({
  params,
  request,
  context,
}: Route.ActionArgs): Promise<RecallAnswer> {
  const asked = await jsonOf(request, recallRequestSchema);
  const { success, data: id } = z.ulid().safeParse(params.transferId);
  if (!success) throw data(null, { status: 404 });
  const recalled = await askFiles(context, (files) => files.recall(id, asked));
  return { failure: recalled.ok ? undefined : recalled.failure };
}

/** Nothing to read here. */
export function loader() {
  throw data(null, { status: 405 });
}
