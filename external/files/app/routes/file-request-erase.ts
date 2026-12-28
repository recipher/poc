import { data } from "react-router";
import { z } from "zod";

import { type EraseAnswer, eraseRequestSchema } from "../lib/erasing";
import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";

import type { Route } from "./+types/file-request-erase";

/** `POST /requests/:fileRequestId/erase`: erases its title, or says why not. */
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

/** Nothing to read here. */
export function loader() {
  throw data(null, { status: 405 });
}
