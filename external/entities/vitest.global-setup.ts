import { databaseSetup } from "@poc/db/testing";

import { entities } from "./db/local.ts";

export default databaseSetup(entities);
