import { testDb } from "@poc/db/testing";

import type { DB } from "../../db/types";

/**
 * The importing test file's own copy of Settings' migrated database, as
 * `settings_app`: each file gets its own, which it shares between its tests.
 */
export const db = await testDb<DB>();
