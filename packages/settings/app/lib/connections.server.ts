import { Resource } from "sst";

import type { ConnectionsSetup } from "../data/settings.server";

/** The `Connections` link: none on a stage without the gateway. */
export function connectionsSetup(): ConnectionsSetup | undefined {
  return "Connections" in Resource ? Resource.Connections : undefined;
}
