import { data } from "react-router";

import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { reviewRequestSchema } from "../lib/sending";

import type { Route } from "./+types/transfer-review";

/**
 * `POST /transfers/review`: what to look at before sending, or why it can't
 * be sent, for the send form. A POST that changes nothing, as file names may
 * name someone, so they never go in an address.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const asked = await jsonOf(request, reviewRequestSchema);
  const result = await askFiles(context, (files) => files.review(asked));
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

/** Nothing to read here. */
export function loader() {
  throw data(null, { status: 405 });
}
