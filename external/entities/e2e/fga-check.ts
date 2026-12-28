import { readFileSync } from "node:fs";

import { fgaFile } from "./config.ts";

/** Whether the suite's FGA store, asked live, gives `email` `relation` on `object`. */
export async function may(email: string, relation: string, object: string) {
  const { apiUrl, storeId, modelId } = JSON.parse(
    readFileSync(fgaFile, "utf8"),
  ) as Record<string, string>;
  const response = await fetch(`${apiUrl}/stores/${storeId}/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      authorization_model_id: modelId,
      tuple_key: { user: `user:${email}`, relation, object },
      consistency: "HIGHER_CONSISTENCY",
    }),
  });
  if (!response.ok) throw new Error(`FGA check: ${response.status}`);
  return ((await response.json()) as { allowed: boolean }).allowed;
}
