import {
  accountNoteAddedDetail,
  accountRecord,
  fileRequestDetailTypes,
  filesSource,
  isNoteAddedEvent,
  isOwningAppAnnouncedEvent,
  timeOffDetailTypes,
  timeOffRecord,
  timesheetDayChangedDetailType,
  timesheetDayRecord,
  timeSource,
  trackDetailTypes,
  trackSource,
  transferDetailTypes,
  workerNoteAddedDetail,
  workerRecord,
  workingPatternDetailTypes,
  workingPatternFields,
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
 * The id of the Worker whose Time off a Time off Event announces, from its
 * `detail`'s `timeOff`. Only the id is checked, as for the owning Apps'.
 */
const timeOffWorkerIds = z
  .object({ timeOff: timeOffRecord.pick({ workerId: true }) })
  .transform(({ timeOff }) => timeOff.workerId);

/**
 * The id of the Worker whose Timesheet day a `Timesheet day changed`
 * saved, from its `detail`'s `timesheetDay`. Only the id is checked.
 */
const timesheetWorkerIds = z
  .object({ timesheetDay: timesheetDayRecord.pick({ workerId: true }) })
  .transform(({ timesheetDay }) => timesheetDay.workerId);

/**
 * The id of the Worker whose Working pattern a Working pattern Event
 * announces, from its `detail`'s `workingPattern`. Only the id is checked,
 * as a ULID.
 */
const workingPatternWorkerIds = z
  .object({ workingPattern: workingPatternFields.pick({ workerId: true }) })
  .transform(({ workingPattern }) => workingPattern.workerId);

/**
 * Where in its `detail` each of Time's Events that nudge names its
 * Worker, by `detail-type`: `Time off added` and `Time off changed`, the
 * Time off Events that change one; `Working pattern added`, `changed` and
 * `removed`; and `Timesheet day changed`.
 */
const timeWorkerIds = new Map<string, z.ZodType<string, unknown>>([
  ...Object.values(timeOffDetailTypes).map(
    (detailType) => [detailType, timeOffWorkerIds] as const,
  ),
  ...Object.values(workingPatternDetailTypes).map(
    (detailType) => [detailType, workingPatternWorkerIds] as const,
  ),
  [timesheetDayChangedDetailType, timesheetWorkerIds],
]);

/**
 * The Nudge for Time's pages about a Time off Event, a Working pattern
 * Event or a `Timesheet day changed` (ADR 0068): named for the Worker, not
 * the Time off, the pattern or the day,
 * since Team's list, a Worker's page and My timesheet are keyed by Worker.
 * A Type's Events, `Time off announced`, which changes no Time off, and
 * `Carry-over expiring`, `Requirement not yet booked` and `Timesheet
 * missing` nudge nobody.
 */
function timeNudge(detailType: string, detail: unknown): Nudged | undefined {
  const workerIds = timeWorkerIds.get(detailType);
  if (!workerIds) return undefined;
  const id = workerIds.safeParse(detail);
  if (!id.success) return undefined;
  return { app: "time", nudge: { kind: "worker", id: id.data } };
}

/** Track's Events, every one of which names its Pay run by `payRunId`. */
const trackDetailTypeSet = new Set<string>(Object.values(trackDetailTypes));

/** The id of the Pay run a Track Event names. Only the id is checked. */
const trackPayRunIds = z
  .object({ payRunId: z.string() })
  .transform(({ payRunId }) => payRunId);

/**
 * The Nudge for Track's pages about a Track Event (ADR 0068): `Pay run
 * added`, `Pay run changed`, `Milestone changed` or `Note added`, each
 * named for its Pay run, which the Pay run page and every list listen for.
 */
function trackNudge(detailType: string, detail: unknown): Nudged | undefined {
  if (!trackDetailTypeSet.has(detailType)) return undefined;
  const id = trackPayRunIds.safeParse(detail);
  if (!id.success) return undefined;
  return { app: "track", nudge: { kind: "pay-run", id: id.data } };
}

/**
 * What each kind of record Files announces is nudged as, and where an Event
 * names it. Only the id is checked.
 */
const filesNudges = [
  {
    kind: "transfer",
    detailTypes: new Set<string>(Object.values(transferDetailTypes)),
    ids: z
      .object({ transferId: z.string() })
      .transform(({ transferId }) => transferId),
  },
  {
    kind: "file-request",
    detailTypes: new Set<string>(Object.values(fileRequestDetailTypes)),
    ids: z
      .object({ fileRequestId: z.string() })
      .transform(({ fileRequestId }) => fileRequestId),
  },
] as const;

/**
 * The Nudge for Files' pages about a Files Event (ADRs 0068, 0117), by the
 * id of its Transfer or File request alone.
 */
function filesNudge(detailType: string, detail: unknown): Nudged | undefined {
  const named = filesNudges.find((each) => each.detailTypes.has(detailType));
  const id = named?.ids.safeParse(detail);
  if (!named || !id?.success) return undefined;
  return { app: "files", nudge: { kind: named.kind, id: id.data } };
}

/**
 * The Nudge for the owning App's pages about the record an Event announces,
 * or a Note was added to, or `undefined` for an Event from no owning App,
 * one with no record id, or `Account announced` or `Worker announced`, which
 * change no record (ADR 0045), so no page need refetch. Time's Time off
 * Events and Timesheet day saves nudge Time's pages about their Worker,
 * Track's Events Track's pages about their Pay run, and Files' Events Files'
 * pages about their Transfer or File request (ADR 0068).
 */
export function forwardedNudge({
  source,
  "detail-type": detailType,
  detail,
}: ForwardedEnvelope): Nudged | undefined {
  if (source === timeSource) return timeNudge(detailType, detail);
  if (source === trackSource) return trackNudge(detailType, detail);
  if (source === filesSource) return filesNudge(detailType, detail);
  if (!Object.hasOwn(kindBySource, source)) return undefined;
  if (isOwningAppAnnouncedEvent({ source, detailType })) return undefined;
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
 * sources, Time's, Track's and Files': publishes each Event as a Nudge on the topic of the
 * App whose pages show its record. An Event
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
