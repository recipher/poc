import { data } from "react-router";
import { z } from "zod";

import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { type MistakeAnswer, mistakeRequestSchema } from "../lib/mistakes";

import type { Route } from "./+types/transfer-mistake";

/**
 * `POST /transfers/:transferId/mistake`: says it isn't for them, answers
 * that, or says what became of the copies, or says why not.
 */
export async function action({
  params,
  request,
  context,
}: Route.ActionArgs): Promise<MistakeAnswer> {
  const asked = await jsonOf(request, mistakeRequestSchema);
  const { success, data: id } = z.ulid().safeParse(params.transferId);
  if (!success) throw data(null, { status: 404 });
  const said = await askFiles(context, (files) => files.sayOf(id, asked));
  return { failure: said.ok ? undefined : said.failure };
}

/** Nothing to read here. */
export function loader() {
  throw data(null, { status: 405 });
}
