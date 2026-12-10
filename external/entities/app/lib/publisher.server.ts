import type { LegalEntityEvent } from "@poc/events";
import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Entities publishes its Events: the platform's Bus, linked as `Bus`
 * by `platformBus()` with only `events:PutEvents` (ADR 0044), one publisher
 * for the process, shared by its writes, its sweep and its migrator. It
 * reads the link when it publishes, so a server without it (Isolation's
 * e2e) still serves; its writes' Events wait in the outbox.
 */
export const publisher: Publisher<LegalEntityEvent> = eventBridgePublisher(
  () => Resource.Bus.name,
);
