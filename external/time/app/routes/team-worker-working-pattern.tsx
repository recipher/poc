import { askFga } from "@poc/fga/react-router.server";
import { data, Link, type ShouldRevalidateFunctionArgs } from "react-router";

import {
  type PatternFormResult,
  WorkingPatterns,
} from "../components/working-patterns";
import type { ProposedPatternChange } from "../data/working-pattern-preview.server";
import { timeDataContext } from "../data/workers.server";
import {
  type WorkingPatternFailure,
  workingPatternsDataContext,
} from "../data/working-patterns.server";
import { isIsoDate, mondayToFriday } from "../lib/days";
import { sectionPaths } from "../lib/sections";
import { notPermitted, sectionsOf } from "../lib/sections.server";
import { todayContext } from "../lib/today.server";
import { standardDayMinutes } from "../lib/working-days";

import type { Route } from "./+types/team-worker-working-pattern";

/**
 * A Worker's Working pattern tab in Team, at
 * `/team/:workerId/working-pattern`: their patterns, each with its
 * History, the Working week that applies before the first, and whether
 * the User may change them: an Approver who decides their time
 * (`can_decide_time`), never on their own page, and nobody while they're
 * Archived. Not found for a Worker whose time the User may not manage
 * (`can_manage_time` on `worker:<id>`) or that Time's Copy doesn't hold;
 * a 503 when FGA doesn't answer.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const { workerId } = params;
  const [manages, decides] = await askFga(context, (asker) =>
    Promise.all([
      asker.check(`worker:${workerId}`, "can_manage_time"),
      asker.check(`worker:${workerId}`, "can_decide_time"),
    ]),
  );
  if (!manages) throw data(null, { status: 404 });
  const time = context.get(timeDataContext);
  const worker = await time.findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  const patternsData = context.get(workingPatternsDataContext);
  const [patterns, calendar, { myTime }] = await Promise.all([
    patternsData.patternsOf(workerId),
    time.workingCalendarInput(workerId, []),
    sectionsOf(context),
  ]);
  const histories = await patternsData.historiesOf(
    patterns.map(({ id }) => id),
  );
  const own = myTime === workerId;
  return {
    worker,
    own,
    patterns: patterns.map(({ id, from, weeks, minutes, version }) => ({
      id,
      from,
      weeks,
      minutes,
      version,
      history: (histories[id] ?? []).map(({ kind, by, at, before, after }) => ({
        kind,
        by: { id: by.id, name: by.name },
        at: at.toISOString(),
        before,
        after,
      })),
    })),
    workingWeek: calendar?.workingWeek ?? mondayToFriday,
    standardDay: calendar?.standardDay ?? standardDayMinutes,
    today: context.get(todayContext),
    writable: decides && !own && !worker.archived,
  };
}

/** Each refusal of a change to a pattern, in words. */
const failureText: Record<WorkingPatternFailure, string> = {
  workerNotFound: "Time doesn’t hold this Worker.",
  workerArchived: "They’re Archived: nobody may change their Working pattern.",
  notFound: "They don’t have that Working pattern any more.",
  beforeStartDate: "It can’t come into force before their Start date.",
  dateTaken:
    "They already have a Working pattern from that date: edit that one.",
  badCycle: "A cycle runs for 1 to 4 weeks.",
  invalidLength: "Give each day a length of up to 24h.",
  noDayWorked: "At least one day needs a length.",
};

/**
 * Adds, edits or removes one of the Worker's patterns, by its `intent`,
 * or, by `preview-add`, `preview-edit` or `preview-remove`, says what
 * doing so would do, saving nothing,
 * once the User is asked `can_decide_time` on them afresh, with
 * `HIGHER_CONSISTENCY` (ADR 0071): Not permitted without it, and on the
 * User's own Worker whatever FGA answers, as nobody sets their own. A
 * form that isn't one of these is a 400 with no answer.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const { workerId } = params;
  const [decides, { myTime }] = await Promise.all([
    askFga(context, (asker) =>
      asker.check(`worker:${workerId}`, "can_decide_time", { mutation: true }),
    ),
    sectionsOf(context),
  ]);
  if (!decides || myTime === workerId) notPermitted();
  const form = await request.formData();
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const patterns = context.get(workingPatternsDataContext);
  const today = context.get(todayContext);
  const intent = text("intent");
  const previewing = intent.startsWith("preview-");
  const kind = previewing ? intent.slice("preview-".length) : intent;
  let change: ProposedPatternChange;
  if (kind === "remove") {
    change = { intent: "remove", id: text("id"), workerId };
  } else if (kind === "add" || kind === "edit") {
    const from = text("from");
    const weeks = Number(text("weeks"));
    const minutes = form
      .getAll("minutes")
      .map((value) => (value === "" ? 0 : Number(value)));
    if (!isIsoDate(from) || minutes.some((value) => Number.isNaN(value))) {
      throw data(null, { status: 400 });
    }
    const input = { workerId, from, weeks, minutes };
    change =
      kind === "add"
        ? { intent: "add", ...input }
        : { intent: "edit", ...input, id: text("id") };
  } else {
    throw data(null, { status: 400 });
  }
  const refused = (failure: WorkingPatternFailure) =>
    data(
      { ok: false, error: failureText[failure] } satisfies PatternFormResult,
      { status: 400 },
    );
  if (previewing) {
    // Worked out afresh on Save: the preview is never trusted.
    const preview = await patterns.previewChange(change, today);
    if (!preview.ok) return refused(preview.failure);
    return { ok: true, effect: preview.value } satisfies PatternFormResult;
  }
  const result =
    change.intent === "remove"
      ? await patterns.removePattern(change, today)
      : change.intent === "add"
        ? await patterns.addPattern(change, today)
        : await patterns.editPattern(change, today);
  if (result.ok) return { ok: true } satisfies PatternFormResult;
  return refused(result.failure);
}

/** A preview changes nothing, so the tab needn't be read again after one. */
export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const intent = formData?.get("intent");
  if (typeof intent === "string" && intent.startsWith("preview-")) return false;
  return defaultShouldRevalidate;
}

/**
 * The Worker's Working patterns, changed by an Approver who decides their
 * time; read-only on the User's own page, pointing nowhere to change it,
 * and for an Archived Worker, saying nobody may.
 */
export default function TeamWorkerWorkingPattern({
  loaderData,
}: Route.ComponentProps) {
  const { worker, own, patterns, workingWeek, standardDay, today, writable } =
    loaderData;
  const note = worker.archived ? (
    <p className="text-sm">
      {worker.name} is Archived: nobody may change their Working pattern.
    </p>
  ) : own ? (
    <p className="rounded-md border bg-muted/40 p-3 text-sm">
      This is you. Your Working pattern isn’t yours to set: another Approver
      does that. Your Time off is on{" "}
      <Link to={sectionPaths.myTime} className="font-medium underline">
        My time off
      </Link>
      .
    </p>
  ) : undefined;
  return (
    <WorkingPatterns
      name={worker.name}
      patterns={patterns}
      workingWeek={workingWeek}
      standardDay={standardDay}
      startDate={String(worker.startDate).slice(0, 10)}
      today={today}
      writable={writable}
      readOnlyNote={note}
    />
  );
}
