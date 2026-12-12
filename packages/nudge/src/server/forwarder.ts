import {
  accountAnnouncedDetailType,
  accountNoteAddedDetail,
  accountRecord,
  isNoteAddedEvent,
  workerAnnouncedDetailType,
  workerNoteAddedDetail,
  workerRecord,
} from "@poc/events";
import { z } from "zod";

import { kindBySource } from "../index.ts";
import { bestEffort, type Nudged, type Nudger } from "./nudger.ts";

/** What EventBridge hands the forwarder: the parts it reads. */
export interface ForwardedEnvelope {
  source: string;
  "detail-type": string;
  detail: unknown;
}

/**
 * The kinds of record the owning Apps announce, which the forwarder nudges
 * about. A Legal Entity's Nudges come from Account's subscriber instead.
 */
type ForwardedKind = (typeof kindBySource)[keyof typeof kindBySource];

/**
 * The id of the record an Event of each kind announces, from its `detail`
 * as `@poc/events` shapes it. Only the id is checked: the rest is the
 * receivers' to validate.
 */
const recordIds = {
  account: z
    .object({ account: accountRecord.pick({ id: true }) })
    .transform(({ account }) => account.id),
  worker: z
    .object({ worker: workerRecord.pick({ id: true }) })
    .transform(({ worker }) => worker.id),
} satisfies Record<ForwardedKind, z.ZodType<string, unknown>>;

/**
 * The id of the record a Note was added to, from a Note added Event's
 * `detail`, which names the record by its id alone.
 */
const notedRecordIds = {
  account: accountNoteAddedDetail
    .pick({ account: true })
    .transform(({ account }) => account),
  worker: workerNoteAddedDetail
    .pick({ worker: true })
    .transform(({ worker }) => worker),
} satisfies Record<ForwardedKind, z.ZodType<string, unknown>>;

/**
 * The Nudge for the owning App's pages about the record an Event announces,
 * or a Note was added to, or `undefined` for an Event from no owning App,
 * one with no record id, or `Account announced` or `Worker announced`, which
 * change no record (ADR 0045), so no page need refetch.
 */
export function forwardedNudge({
  source,
  "detail-type": detailType,
  detail,
}: ForwardedEnvelope): Nudged | undefined {
  if (!Object.hasOwn(kindBySource, source)) return undefined;
  if (
    detailType === accountAnnouncedDetailType ||
    detailType === workerAnnouncedDetailType
  )
    return undefined;
  const kind = kindBySource[source as keyof typeof kindBySource];
  // A Note added's names its record by id alone.
  const ids = isNoteAddedEvent({ source, detailType })
    ? notedRecordIds
    : recordIds;
  const id = ids[kind].safeParse(detail);
  if (!id.success) return undefined;
  return { app: kind, nudge: { kind, id: id.data } };
}

/**
 * The forwarder's Lambda handler, on the Bus filtered on the owning Apps'
 * sources: publishes each Event as a Nudge on the owning App's topic. An Event
 * goes out only after its write commits, so the owning App's pages refetch
 * committed data. A failed publish is logged and swallowed, so EventBridge
 * doesn't retry it.
 *
 * While `paused`, the whole suite under Maintenance (ADR 0048), it drops
 * every Event: no page is open to refetch.
 */
export function forwarderHandler(
  nudger: Nudger,
  {
    paused = async () => false,
  }: {
    /** Whether the Shell's writers are paused: `writerPaused("shell")`. */
    paused?: () => Promise<boolean>;
  } = {},
) {
  const nudges = bestEffort(nudger);
  return async (envelope: ForwardedEnvelope): Promise<void> => {
    if (await paused()) {
      console.log("Dropped a Nudge: the suite is under Maintenance.");
      return;
    }
    const forwarded = forwardedNudge(envelope);
    if (forwarded) await nudges.nudge(forwarded.app, forwarded.nudge);
  };
}
