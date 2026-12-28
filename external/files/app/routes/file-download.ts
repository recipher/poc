import { data } from "react-router";

import { downloadRequestSchema, fileIdSchema } from "../lib/downloads";
import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { requestedFrom } from "../lib/requested-from.server";

import type { Route } from "./+types/file-download";

/**
 * `POST /transfers/files/:fileId/download`: a link that saves one file, once
 * its Download has been kept, or why not. The link is for the page that
 * asked alone, so no cache keeps it.
 */
export async function action({ params, request, context }: Route.ActionArgs) {
  const { side } = await jsonOf(request, downloadRequestSchema);
  const { success, data: fileId } = fileIdSchema.safeParse(params.fileId);
  if (!success) throw data(null, { status: 404 });
  const result = await askFiles(context, (files) =>
    files.download({ fileId, side }, requestedFrom(request)),
  );
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

/** Nothing to read here. */
export function loader() {
  throw data(null, { status: 405 });
}
