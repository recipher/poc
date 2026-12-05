import { databaseSetup } from "../src/testing/index.ts";
import { fixture } from "./fixture.ts";

export default databaseSetup(fixture);
