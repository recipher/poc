import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Settings publishes its Events: the stage's linked Bus, one
 * publisher for the process, which its sweep imports. It reads the link
 * when it publishes, so a process without it still runs; the Events wait in
 * the outbox.
 */
export const settingsPublisher = eventBridgePublisher(() => Resource.Bus.name);
