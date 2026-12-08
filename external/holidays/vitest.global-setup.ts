import { databaseSetup } from "@poc/db/testing";

import { holidays } from "./db/local.ts";

export default databaseSetup(holidays);
