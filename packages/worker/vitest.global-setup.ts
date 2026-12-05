import { databaseSetup } from "@poc/db/testing";

import { worker } from "./db/local.ts";

export default databaseSetup(worker);
