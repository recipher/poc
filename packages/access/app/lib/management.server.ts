import { Resource } from "sst";

import { managementClient } from "./management-client.server";

/**
 * Access's Management API client, from its `AccessManagement` link, which no
 * other package has. Undefined on stages without one, where Access's API
 * answers that it isn't configured.
 */
export const management =
  "AccessManagement" in Resource
    ? managementClient(Resource.AccessManagement)
    : undefined;
