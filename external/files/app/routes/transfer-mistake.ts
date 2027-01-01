import { data } from "react-router";
import { z } from "zod";

import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import {
  type MistakeAnswer,
  type MistakeRequest,
  mistakeRequestSchema,
} from "../lib/mistakes";
import { mistakeToasts } from "../lib/files-toasts";
import { postedIn, toastSave } from "../lib/toast-save";

import type { Route } from "./+types/transfer-mistake";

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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const { act } = await postedIn<MistakeRequest>(request);
  return toastSave(serverAction, mistakeToasts[act]);
}

export function loader() {
  throw data(null, { status: 405 });
}
