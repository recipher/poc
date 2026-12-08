import type { PageViewedEvent, SessionEndedEvent } from "@poc/events";
import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where the Shell puts its Events, `Page viewed` and `Session ended`: the
 * stage's linked Bus, one publisher for the process. It reads the link when
 * it publishes, so a process without it still runs; its Events are only lost
 * (ADR 0037).
 */
export const shellPublisher: Publisher<PageViewedEvent | SessionEndedEvent> =
  eventBridgePublisher(() => Resource.Bus.name);
