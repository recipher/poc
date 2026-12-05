import { databaseSetup } from "@poc/db/testing";

import { account } from "./db/local.ts";

export default databaseSetup(account);
