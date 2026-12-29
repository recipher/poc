import { z } from "zod";

import { unknownCopy } from "../lib/copies.ts";

export const idAndName = z.object({ id: z.string(), name: z.string() });

export function accountOf({
  accountId,
  account,
}: {
  accountId: string | null;
  account: { name: string } | null;
}) {
  return accountId
    ? { id: accountId, name: account?.name ?? unknownCopy.account }
    : null;
}
