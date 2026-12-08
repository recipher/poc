import { databaseSetup } from "@poc/db/testing";

import { settings } from "./db/local.ts";

export default databaseSetup(settings);
