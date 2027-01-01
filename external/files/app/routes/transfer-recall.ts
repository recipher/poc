import { data } from "react-router";
import { z } from "zod";

import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { type RecallAnswer, recallRequestSchema } from "../lib/recalling";
import { recalledToast } from "../lib/files-toasts";
import { toastSave } from "../lib/toast-save";

import type { Route } from "./+types/transfer-recall";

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

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return toastSave(serverAction, recalledToast);
}

export function loader() {
  throw data(null, { status: 405 });
}
