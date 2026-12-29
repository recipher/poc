import { Resource } from "sst";

import { managementClient } from "./management-client.server.ts";

export const management =
  "SettingsManagement" in Resource
    ? managementClient(Resource.SettingsManagement)
    : undefined;
