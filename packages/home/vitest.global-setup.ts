import { databaseSetup } from "@poc/db/testing";

import { home } from "./db/local.ts";

export default databaseSetup(home);
