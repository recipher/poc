import { databaseSetup } from "@poc/db/testing";

import { track } from "./db/local.ts";

// A migrated, seeded copy of Track's database for each test file.
export default databaseSetup(track);
