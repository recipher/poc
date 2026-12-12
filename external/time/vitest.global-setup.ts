import { databaseSetup } from "@poc/db/testing";

import { time } from "./db/local.ts";

export default databaseSetup(time);
