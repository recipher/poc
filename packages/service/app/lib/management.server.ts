import { Resource } from "sst";

import { managementClient } from "./management-client.server";

export const management =
  "ServiceManagement" in Resource
    ? managementClient(Resource.ServiceManagement)
    : undefined;
