import type { EmailChangedEvent } from "@poc/events";
import {
  announceSessionEnded,
  eventBridgePublisher,
  type Publisher,
} from "@poc/events/server";
import { Resource } from "sst";

/**
 * Where Settings publishes its Events, `Email changed`: the stage's linked
 * Bus, one publisher for the process, which its sweep imports. It reads the
 * link when it publishes, so a process without it still runs; the Events
 * wait in the outbox.
 */
export const settingsPublisher: Publisher<EmailChangedEvent> =
  eventBridgePublisher(() => Resource.Bus.name);

/**
 * Puts `Session ended` on the Bus, best-effort and without the outbox, when
 * `endSession` ends a Session after an Email change, for Service to show it
 * as signed out (ADR 0037). It's sent under the Shell's `source`, which only
 * Service hears.
 */
export const settingsSessionEnded = announceSessionEnded(
  eventBridgePublisher(() => Resource.Bus.name),
);
