import { data } from "react-router";
import type { z } from "zod";

/**
 * What `request` posts as JSON, or `undefined` when it isn't any. JSON alone,
 * which another site's page can't send with the User's Session: a 415 for
 * anything else. Our own form posts as one when it's sent before the page's
 * scripts load, so the page says what to do, and nothing of what was typed.
 */
export async function postedJson(request: Request): Promise<unknown> {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    throw data(null, {
      status: 415,
      statusText:
        "Nothing was saved, because the page was still loading. Go back and try again.",
    });
  }
  return (await request.json().catch(() => undefined)) as unknown;
}

export async function jsonOf<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.infer<Schema>> {
  const asked = schema.safeParse(await postedJson(request));
  if (!asked.success) throw data(null, { status: 400 });
  return asked.data;
}
