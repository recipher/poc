import { data } from "react-router";

import { askFiles } from "../lib/files-data.server";
import { uploadRequestSchema } from "../lib/sending";

import type { Route } from "./+types/transfer-uploads";

/**
 * `POST /transfers/uploads`: a link to upload one file by, or why not, for
 * the send form, just before each upload. JSON alone, which another site's
 * page can't send with the User's Session.
 */
export async function action({ request, context }: Route.ActionArgs) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    throw data(null, { status: 415 });
  }
  const asked = uploadRequestSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!asked.success) throw data(null, { status: 400 });
  const result = await askFiles(context, (files) =>
    files.signUpload(asked.data),
  );
  // The link writes to storage for whoever holds it.
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

/** Nothing to read here. */
export function loader() {
  throw data(null, { status: 405 });
}
