import { isolated } from "@poc/frame/isolation.server";

import type { LaunchSync } from "../data/syncs.server.ts";
import { holidaysDb } from "../lib/db.server.ts";
import { fakeSource } from "./fake-source.ts";
import type { Source } from "./source.ts";
import { runSync } from "./sync.server.ts";

/** How long the fake takes over each call in Isolation, to watch it work. */
const isolatedDelay = 1500;

/**
 * No source at all: deployed, until Sync's Lambda is declared (#281), a
 * run fails at once ("something went wrong") rather than stay running.
 */
const noSource: Source = {
  async countries() {
    throw new Error("Sync runs only in Isolation until its Lambda is declared");
  },
  async holidays() {
    throw new Error("Sync runs only in Isolation until its Lambda is declared");
  },
};

/**
 * Runs a started Sync without waiting for it. In Isolation (`POC_ISOLATED`)
 * it runs Sync's core in the server process, on the fake source (a handful
 * of Countries, the rest empty, a short delay per call), and announces
 * nothing.
 */
export const launchSync: LaunchSync = (id) => {
  void runSync(holidaysDb(), id, {
    source: isolated() ? fakeSource({ delay: isolatedDelay }) : noSource,
    announce: async () => {},
  }).catch((error: unknown) => console.error(`Sync ${id} failed`, error));
};
