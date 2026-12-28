import { data } from "react-router";
import type { z } from "zod";

/**
 * The JSON `request` posts, as `schema` has it. JSON alone, which another
 * site's page can't send with the User's Session: a 415 for anything else,
 * and a 400 for JSON the schema refuses.
 */
export async function jsonOf<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.infer<Schema>> {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    throw data(null, { status: 415 });
  }
  const asked = schema.safeParse(await request.json().catch(() => undefined));
  if (!asked.success) throw data(null, { status: 400 });
  return asked.data;
}
