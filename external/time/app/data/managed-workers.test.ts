// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { type CheckClient, fgaAsker } from "@poc/fga";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createTimeData } from "./workers.server.ts";

const data = createTimeData(await testDb<DB>());
const email = "helenward@recipher.co.uk";
const hannah = "01KZ0000000000000000000HP1";
const oliver = "01KZ0000000000000000000BE1";

/** The Workers FGA says helen's HR team covers. */
let covered: string[] = [];
const client: CheckClient = {
  check: async () => ({ allowed: false }),
  batchCheck: async () => ({ result: [] }),
  listObjects: async ({ relation }) => ({
    objects:
      relation === "can_manage_time" ? covered.map((id) => `worker:${id}`) : [],
  }),
};
/** Whose time helen manages, as a new request asks. */
const managed = async () =>
  (await data.sections(fgaAsker({ client, email }), email)).managed;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-15T09:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

it("catches up within 5 minutes when a Worker enters or leaves an HR team member's coverage", async () => {
  covered = [oliver];
  expect(await managed()).toEqual([oliver]);

  covered = [hannah];
  vi.setSystemTime(new Date("2026-06-15T09:05:01Z"));

  expect(await managed()).toEqual([hannah]);
});
