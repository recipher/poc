import { databaseSetup } from "@poc/db/testing";

import { service } from "./db/local.ts";

export default databaseSetup(service);
