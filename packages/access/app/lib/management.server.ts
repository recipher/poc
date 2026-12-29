import { Resource } from "sst";

import { managementClient } from "./management-client.server";

export const management =
  "AccessManagement" in Resource
    ? managementClient(Resource.AccessManagement)
    : undefined;
