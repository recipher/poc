import type {
  EmailChangedEvent,
  EmailChangeRefusedEvent,
  SessionEndedEvent,
} from "@poc/events";
import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

export type SettingsOutboxEvent = EmailChangedEvent | EmailChangeRefusedEvent;

/**
 * Reads `Resource.Bus` lazily on publish so processes without a Bus still run;
 * outbox Events wait for the sweep (ADR 0031, ADR 0037, ADR 0042).
 */
export const settingsPublisher: Publisher<
  SettingsOutboxEvent | SessionEndedEvent
> = eventBridgePublisher(() => Resource.Bus.name);
