import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Files publishes its Events: the platform's Bus, linked as `Bus` by
 * `platformBus()` with only `events:PutEvents` (ADR 0044), one publisher
 * for the process, for its sweep and its migrator. It reads the link when
 * it publishes.
 */
export const publisher = eventBridgePublisher(() => Resource.Bus.name);
