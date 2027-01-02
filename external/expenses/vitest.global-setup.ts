import { databaseSetup } from "@poc/db/testing";

import { expenses } from "./db/local.ts";

// A migrated, seeded copy of Expenses' database for each test file.
export default databaseSetup(expenses);
