/**
 * `AccessSubscriber`'s Lambda handler: what Access does with the Events it
 * hears. It makes each Worker's and Account's Owner a User (ADR 0017), and
 * on Settings' `Email changed` moves an Administrator to their new email
 * (ADR 0034).
 */

import {
  maintenanceReader,
  type MaintenanceReader,
} from "@poc/auth/maintenance";
import { settingsDetailTypes } from "@poc/events";
import {
  bufferedHandler,
  eventHandler,
  type SqsBatch,
  type SqsBatchResponse,
} from "@poc/events/server";
import type { TupleClients } from "@poc/fga";

import { moveAdministrator } from "./email-change.server.ts";
import { ownersReceiver, type OwnersHandlerOptions } from "./owners.server.ts";

export interface AccessSubscriberOptions extends OwnersHandlerOptions {
  /** The tuples' clients (Reads as `Fga`, writes as `FgaWriter`), made when first needed. */
  fga: () => TupleClients;
  /** The Maintenance switch (ADR 0048): by default, the stage's. */
  maintenance?: MaintenanceReader;
}

/**
 * Takes a batch from its queue (`bufferedHandler`, ADR 0048) and, for each
 * record, validates the EventBridge envelope, then upserts an Owner, or
 * moves an Administrator. An Event that fails (Auth0 or FGA refusing, or
 * rate-limiting) is retried, without the rest of its batch, then lands in
 * `AccessFailedEvents`. While Access, or the suite, is under Maintenance,
 * it hands each batch back.
 */
export function accessSubscriberHandler({
  fga,
  maintenance = maintenanceReader(),
  ...owners
}: AccessSubscriberOptions): (batch: SqsBatch) => Promise<SqsBatchResponse> {
  const receiveOwner = ownersReceiver(owners);
  // One client per container.
  let clients: TupleClients | undefined;

  return bufferedHandler(
    eventHandler({
      receive: async (event) => {
        if (event.detailType === settingsDetailTypes.emailChanged) {
          clients ??= fga();
          await moveAdministrator(clients, event.detail);
          return;
        }
        await receiveOwner(event);
      },
    }),
    { app: "access", maintenance },
  );
}
