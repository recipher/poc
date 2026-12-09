/**
 * `AccessSubscriber`'s Lambda handler: what Access does with the Events it
 * hears. It makes each Worker's and Account's Owner a User (ADR 0017), and
 * on Settings' `Email changed` moves an Administrator to their new email
 * (ADR 0034).
 */

import { settingsDetailTypes } from "@poc/events";
import { eventHandler, type EventBridgeEnvelope } from "@poc/events/server";
import type { TupleClients } from "@poc/fga";

import { moveAdministrator } from "./email-change.server.ts";
import { ownersReceiver, type OwnersHandlerOptions } from "./owners.server.ts";

export interface AccessSubscriberOptions extends OwnersHandlerOptions {
  /** The tuples' clients (Reads as `Fga`, writes as `FgaWriter`), made when first needed. */
  fga: () => TupleClients;
}

/**
 * Validates the EventBridge envelope, then upserts an Owner, or moves an
 * Administrator. What it throws (Auth0 or FGA refusing, or rate-limiting)
 * is retried, then lands in `AccessFailedEvents`.
 */
export function accessSubscriberHandler({
  fga,
  ...owners
}: AccessSubscriberOptions): (envelope: EventBridgeEnvelope) => Promise<void> {
  const receiveOwner = ownersReceiver(owners);
  // One client per container.
  let clients: TupleClients | undefined;

  return eventHandler({
    receive: async (event) => {
      if (event.detailType === settingsDetailTypes.emailChanged) {
        clients ??= fga();
        await moveAdministrator(clients, event.detail);
        return;
      }
      await receiveOwner(event);
    },
  });
}
