import { data } from "react-router";
import { z } from "zod";

import { type EraseAnswer, eraseRequestSchema } from "../lib/erasing";
import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { erasedToasts } from "../lib/files-toasts";
import { toastSave } from "../lib/toast-save";

import type { Route } from "./+types/file-request-erase";

export async function action({
  params,
  request,
  context,
}: Route.ActionArgs): Promise<EraseAnswer> {
  const { reason } = await jsonOf(request, eraseRequestSchema);
  const { success, data: id } = z.ulid().safeParse(params.fileRequestId);
  if (!success) throw data(null, { status: 404 });
  const erased = await askFiles(context, (files) =>
    files.eraseFileRequestTitle(id, reason),
  );
  return { failure: erased.ok ? undefined : erased.failure };
}

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return toastSave(serverAction, erasedToasts.title);
}

export function loader() {
  throw data(null, { status: 405 });
}
