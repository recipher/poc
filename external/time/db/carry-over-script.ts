// `npm run carry-over`: makes the missing Carry-overs (ADR 0073) in the
// local `time` database, by the same function the job runs, connecting as
// `time_app`, to watch a Leave year end in Isolation. Today is
// `TIME_TODAY` when it's set, as the dev server reads it, else the day it
// is in UTC. Only when asked: the dev server never runs it.
import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local";

import { makeCarryOvers } from "../app/data/carry-overs.server.ts";
import { localTodayOf } from "../app/lib/today.server.ts";
import { time } from "./local.ts";
import type { DB } from "./types.ts";

const db = createDb<DB>({ ...appConnection(time.app), ssl: false }, { max: 1 });

try {
  const today = localTodayOf();
  const made = await makeCarryOvers(db, today);
  console.log(`Made ${made} Carry-overs on ${today}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error("Run it again: it only ever makes the missing ones.");
  process.exitCode = 1;
} finally {
  await db.destroy();
}
