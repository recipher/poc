import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Account's writes publish their Events: the stage's linked Bus, one
 * publisher for the process. It reads the link when it publishes, so a
 * server without it still serves; its writes' Events wait in the outbox.
 */
export const accountPublisher = eventBridgePublisher(() => Resource.Bus.name);
