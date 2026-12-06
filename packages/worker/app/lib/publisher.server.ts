import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Worker publishes its Events: the stage's linked Bus, one publisher
 * for the process, shared by its writes, its sweep and its migrator. It reads
 * the link when it publishes, so a server without it still serves; its
 * writes' Events wait in the outbox.
 */
export const workerPublisher = eventBridgePublisher(() => Resource.Bus.name);
