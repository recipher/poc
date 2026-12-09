import type {
  EmailChangedEvent,
  EmailChangeRefusedEvent,
  SessionEndedEvent,
} from "@poc/events";
import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

/**
 * What Settings' outbox holds: `Email changed`, from a confirmed Email
 * change (ADR 0031), and `Email change refused`, from a request its
 * subscriber couldn't start (ADR 0042).
 */
export type SettingsOutboxEvent = EmailChangedEvent | EmailChangeRefusedEvent;

/**
 * Where Settings publishes its Events, its outbox's, and `Session ended`
 * once an Email change has ended the Session (ADR 0037): the stage's linked
 * Bus, one publisher for the process, which its sweep and its subscriber
 * import. It reads the link when it publishes, so a process without it
 * still runs; the outbox's Events wait there.
 */
export const settingsPublisher: Publisher<
  SettingsOutboxEvent | SessionEndedEvent
> = eventBridgePublisher(() => Resource.Bus.name);
