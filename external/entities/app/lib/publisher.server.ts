import type { LegalEntityEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";

/**
 * Where Entities' writes publish their Events. Entities doesn't reach the
 * platform's Bus yet, so it publishes nothing: it refuses, which leaves any
 * Event in the outbox, for the drain that comes with announcing Legal
 * Entities through the Bus (ADR 0044).
 */
export const publisher: Publisher<LegalEntityEvent> = {
  async publish() {
    throw new Error("Entities doesn't publish its Events to the Bus yet");
  },
};
