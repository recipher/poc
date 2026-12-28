import { data } from "react-router";

import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { uploadRequestSchema } from "../lib/sending";

import type { Route } from "./+types/transfer-uploads";

/**
 * `POST /transfers/uploads`: a link to upload one file by, or why not, for
 * the send form, just before each upload.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const asked = await jsonOf(request, uploadRequestSchema);
  const result = await askFiles(context, (files) => files.signUpload(asked));
  // The link writes to storage for whoever holds it.
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

/** Nothing to read here. */
export function loader() {
  throw data(null, { status: 405 });
}
