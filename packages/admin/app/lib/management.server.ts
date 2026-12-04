import { Resource } from "sst";

import { managementClient } from "./management-client.server";

/**
 * Admin's Management API client, from its `AdminManagement` link, which no
 * other package has. Undefined on stages without one, where Admin's API
 * answers that it isn't configured.
 */
export const management =
  "AdminManagement" in Resource
    ? managementClient(Resource.AdminManagement)
    : undefined;
