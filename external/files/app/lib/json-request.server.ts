import { data } from "react-router";
import type { z } from "zod";

/**
 * What `request` posts as JSON, or `undefined` when it isn't any. JSON alone,
 * which another site's page can't send with the User's Session: a 415 for
 * anything else.
 */
export async function postedJson(request: Request): Promise<unknown> {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    throw data(null, { status: 415 });
  }
  return (await request.json().catch(() => undefined)) as unknown;
}

/** `postedJson`, as `schema` has it: a 400 for JSON the schema refuses. */
export async function jsonOf<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.infer<Schema>> {
  const asked = schema.safeParse(await postedJson(request));
  if (!asked.success) throw data(null, { status: 400 });
  return asked.data;
}
