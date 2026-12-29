import type { RouterContextProvider } from "react-router";

import { fgaContext } from "./react-router.server.ts";
import { administratorGrants, fakeAsker, type Grants } from "./testing.ts";

/**
 * Puts on `context` a fake asker for a User with `grants` (an
 * Administrator's, unless given). `stale` is what FGA's lagging reads still
 * grant (see `fakeAsker`).
 */
export function withFga(
  context: RouterContextProvider,
  grants: Grants = administratorGrants(),
  { stale }: { stale?: Grants } = {},
): RouterContextProvider {
  context.set(fgaContext, fakeAsker(grants, { stale }));
  return context;
}
