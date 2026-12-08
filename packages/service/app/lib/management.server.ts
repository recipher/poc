import { Resource } from "sst";

import { managementClient } from "./management-client.server";

/**
 * Service's Management API client, from its `ServiceManagement` link, which
 * no other package has. Undefined on stages without one, where the Trail
 * names Users by their `sub`.
 */
export const management =
  "ServiceManagement" in Resource
    ? managementClient(Resource.ServiceManagement)
    : undefined;
