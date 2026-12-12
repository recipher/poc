import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { isolated } from "@poc/frame/isolation.server";
import { Resource } from "sst";

import type { HolidaysOutboxEvent } from "../data/country-years.server.ts";

const bus = eventBridgePublisher(() => Resource.Bus.name);

/**
 * Where Holidays publishes its outbox: the platform's Bus, linked as `Bus`
 * by `platformBus()` with only `events:PutEvents` (ADR 0044), one publisher
 * for the process, shared by the site's writes, Sync's Lambda, the sweep and
 * the migrator. It reads the link when it publishes.
 *
 * In Isolation (`POC_ISOLATED`) it accepts every Event and publishes none:
 * Isolated Holidays announces nothing, so its fake Syncs and edits never
 * reach the stage's Copies.
 */
export const publisher: Publisher<HolidaysOutboxEvent> = {
  async publish(events, options) {
    if (isolated()) return;
    await bus.publish(events, options);
  },
};
