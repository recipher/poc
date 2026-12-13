import { databaseSetup } from "@poc/db/testing";

import { time } from "./db/local.ts";
import { localCopies } from "./db/seed.ts";

// The Copies alone: each test writes the Types, Policies and Time off it
// needs, and `db/seed-records.test.ts` seeds Time's own records itself.
export default databaseSetup({ ...time, seed: localCopies });
