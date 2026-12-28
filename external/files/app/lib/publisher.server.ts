import type { FilesEvent } from "@poc/events";
import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Files publishes its Events: the platform's Bus, linked as `Bus` by
 * `platformBus()` with only `events:PutEvents` (ADR 0044), one publisher
 * for the process, shared by its writes, its scan results, its hourly job, its
 * sweep and its migrator. It reads the link when it publishes, so a server
 * without it still serves, and its writes' Events wait in the outbox.
 */
export const publisher: Publisher<FilesEvent> = eventBridgePublisher(
  () => Resource.Bus.name,
);
