import { databaseSetup } from "@poc/db/testing";

import { fixture } from "./fixture.ts";

export default databaseSetup(fixture);
