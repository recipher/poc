import { Resource } from "sst";

import { managementClient } from "./management-client.server.ts";

/**
 * Settings' Management API client, from its `SettingsManagement` link,
 * which no other package has. Undefined on stages without one, where
 * Settings says changing a name isn't set up.
 */
export const management =
  "SettingsManagement" in Resource
    ? managementClient(Resource.SettingsManagement)
    : undefined;
