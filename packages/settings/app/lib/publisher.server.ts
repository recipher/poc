import type { EmailChangedEvent, SessionEndedEvent } from "@poc/events";
import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Settings publishes its Events, `Email changed`, and `Session ended`
 * once an Email change has ended the Session (ADR 0037): the stage's linked
 * Bus, one publisher for the process, which its sweep imports. It reads the
 * link when it publishes, so a process without it still runs; `Email
 * changed` waits in the outbox.
 */
export const settingsPublisher: Publisher<
  EmailChangedEvent | SessionEndedEvent
> = eventBridgePublisher(() => Resource.Bus.name);
