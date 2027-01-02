import { databaseSetup } from "@poc/db/testing";

import { payroll } from "./db/local.ts";

// A migrated, seeded copy of Payroll's database for each test file.
export default databaseSetup(payroll);
