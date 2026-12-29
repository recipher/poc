/**
 * `AccessSubscriber`'s Lambda handler: what Access does with the Events it
 * hears. It makes each Worker's and Account's Owner, and each member of an
 * Account, Operations team or Payroll provider, a User (ADR 0017), and
 * on Settings' `Email changed` moves an Administrator to their new email
 * (ADR 0034).
 */

import { writerPaused } from "@poc/auth/maintenance";
import { settingsDetailTypes } from "@poc/events";
import {
  bufferedHandler,
  type BufferedOptions,
  eventHandler,
  type SqsBatch,
  type SqsBatchResponse,
} from "@poc/events/server";
import type { TupleClients } from "@poc/fga";

import { moveAdministrator } from "./email-change.server.ts";
import { ownersReceiver, type OwnersHandlerOptions } from "./owners.server.ts";

export interface AccessSubscriberOptions
  extends OwnersHandlerOptions, Partial<BufferedOptions> {
  fga: () => TupleClients;
}

/** Uses `bufferedHandler` (ADR 0048): retries individual failing Events and hands batches back during Maintenance. */
export function accessSubscriberHandler({
  fga,
  paused = writerPaused("access"),
  sqs,
  queueUrl,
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
    { paused, sqs, queueUrl },
  );
}
