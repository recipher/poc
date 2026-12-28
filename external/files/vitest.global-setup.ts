import { databaseSetup } from "@poc/db/testing";

import { files } from "./db/local.ts";

// A migrated, seeded copy of Files' database for each test file.
export default databaseSetup(files);
