import { userContext } from "@poc/auth/react-router.server";
import { askFga } from "@poc/fga/react-router.server";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useCallback, useState } from "react";
import { toastSubmission } from "@poc/ui/react-router";
import { data, Link, useLocation, useSearchParams } from "react-router";

import {
  ArrivalCardActions,
  ArrivalDialog,
} from "../components/arrival-dialogs";
import { BalancesStrip } from "../components/balances-strip";
import { DeclinedAndCancelled } from "../components/declined-and-cancelled";
import { LeaveYears } from "../components/leave-years";
import { byStartDateText, leaveYearsText } from "../lib/leave-year-names";
import {
  OccasionDialog,
  OccasionRowActions,
} from "../components/occasion-dialog";
import { OutsideNotes } from "../components/outside-notes";
import { TimeOffDetail } from "../components/time-off-detail";
import {
  type TimeOffDraft,
  TimeOffForm,
  type TimeOffStart,
} from "../components/time-off-form";
import type { TimeOffSpan } from "../lib/time-off";
import { CalendarKey, YearCalendar } from "../components/year-calendar";
import {
  ArrivalRequestsCard,
  Decide,
  RequestCard,
  UndecidedNotice,
} from "../components/request-card";
import { approverTimeOffAction } from "../data/time-off-actions.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timeDataContext } from "../data/workers.server";
import { approverMay } from "../lib/approver-time-off";
import {
  type ArrivalEditing,
  openingArrival,
  useOpening,
} from "../lib/arrival-opening";
import { shortDayText } from "../lib/days";
import { mayChange, type OccasionEditing } from "../lib/occasion-opening";
import { keepTeamSearch } from "../lib/search";
import { decidingOf, stepsShownOf } from "../lib/approval-steps";
import { approverRolesOf, deciderOf, timeAccessOf } from "../lib/decider";
import { rereadUnlessPreviewed } from "../lib/previews";
import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";
import {
  arrivalOutsideBeside,
  decisionCardsOf,
  requestsToDecideOf,
  withDeciding,
} from "../lib/requests-to-decide.server";
import { isTimeOffSaved, timeOffToasts } from "../lib/time-off-toasts";
import { useFocusKept } from "../lib/use-focus-kept";
import { workerYearOf } from "../lib/worker-year.server";

import type { Route } from "./+types/team-worker-time-off";

const noDays: TimeOffDraft = { firstDay: "", lastDay: "" };

function timeOffPathOf(request: Request, workerId: string) {
  const page = `${sectionPaths.team}/${workerId}`;
  const tab = `${page}/time-off`;
  const { pathname } = new URL(request.url);
  return pathname === tab || pathname.startsWith(`${tab}/`) ? tab : page;
}

/**
 * A Worker's Time off tab in Team, for the Leave year `:year` starts in:
 * their Leave year as `workerYearOf` reads it, every Type's Time off
 * included, and whether they're the User's own Worker. It's at the tab's
 * own address, `/team/:workerId/time-off/:year?`, and at the Worker's
 * page's, `/team/:workerId/:year?`, and its links keep to the one it's at
 * (`path`). Not found for a Worker whose time the User may not manage
 * (`can_manage_time` on `worker:<id>`), or that Time's Copy doesn't hold;
 * a 503 when FGA doesn't answer. An Archived Worker's tab opens, with
 * their existing Time off.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { workerId } = params;
  const [{ manages, decides }, asked] = await askFga(context, (asker) =>
    Promise.all([
      timeAccessOf(asker, workerId),
      approverRolesOf(asker, workerId),
    ]),
  );
  if (!manages) throw data(null, { status: 404 });
  const worker = await context.get(timeDataContext).findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  const path = timeOffPathOf(request, workerId);
  const [year, { myTime }] = await Promise.all([
    workerYearOf(context, request, { workerId, year: params.year, path }),
    sectionsOf(context),
  ]);
  const own = myTime === workerId;
  // Never on their own, whatever FGA answers.
  const roles = { ...asked, own: asked.own || own };
  const { id: userId } = context.get(userContext);
  const requests = withDeciding(
    await requestsToDecideOf(context, year),
    roles,
    userId,
  );
  const decider = deciderOf({ decides }, own);
  const { opened, offered } = year.view;
  const mayRecord = decider === "decide" && !worker.archived;
  return {
    worker,
    path,
    own,
    decider,
    roles,
    // What recording needing approval does to the steps it follows now.
    toFollow: mayRecord
      ? await context.get(timeOffDataContext).stepsToFollow(workerId)
      : undefined,
    // The copy Approved Time off gains days by: its own, and no passes, which
    // hold emails.
    openedCopy:
      year.openedApproval && opened?.state === "approved"
        ? {
            steps: year.openedApproval.steps,
            typeId: year.openedApproval.typeId,
          }
        : undefined,
    requests: decisionCardsOf(requests, year.view.arrivals),
    ...year.view,
    openedDeciding:
      year.openedApproval && opened?.state === "requested"
        ? decidingOf(year.openedApproval, roles, userId)
        : undefined,
    openedSteps:
      year.openedApproval && opened
        ? stepsShownOf(year.openedApproval, opened.state)
        : [],
    // The cards say what of each request falls outside its Window.
    arrivalOutside: arrivalOutsideBeside(requests, year.view),
    // What the User may record for them: Leave, and anything needing
    // approval, only when they decide the Worker's time.
    recordable:
      own || worker.archived
        ? []
        : offered.filter(
            (type) =>
              decider === "decide" ||
              (type.family === "absence" && !type.approval),
          ),
    approverMay:
      opened && !own
        ? approverMay(opened, { decides: decider === "decide" })
        : undefined,
  };
}

/**
 * Records, decides, corrects, cancels or ends the Worker's Time off, as
 * `approverTimeOffAction` lets the User, asked afresh: nobody decides,
 * records Leave for, corrects or cancels their own.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  return approverTimeOffAction(request, context, params.workerId);
}

export function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, timeOffToasts, isTimeOffSaved);
}

export const shouldRevalidate = rereadUnlessPreviewed;

/**
 * The Worker's Balances for the Leave year shown, the Leave
 * year as twelve months with a switch above it to the year before or after, the
 * key, and the year's Declined and Cancelled Time off beneath. Clicking
 * Time off, or one in the list, opens it in a dialog (`?timeoff=<id>`).
 * Each Requested request is a card above the calendar, to approve or
 * decline there or in the dialog, where the Approver also corrects,
 * cancels or ends what's opened; everything asked for one Arrival shares
 * one card, decided together or one by one. "Record time off", or clicking a first
 * and a last free day on the calendar, records Time off for the Worker in
 * a dialog with My time off's form. On the User's own page, it says it isn't
 * theirs to decide or record, and an Archived Worker gets no new Time off.
 * An Approver puts each Arrival's actual date in and edits it from its
 * cards or its leave (`?arrival=<id>`), as the Worker does on their own.
 */
export default function TeamWorker({ loaderData }: Route.ComponentProps) {
  const {
    worker,
    path,
    own,
    decider,
    roles,
    toFollow,
    openedCopy,
    requests,
    year,
    yearBefore,
    yearAfter,
    bounds,
    shown,
    byStartDate,
    balances,
    brokenLimits,
    requirements,
    rollingCards,
    occasionCards,
    arrivalCards,
    arrivals,
    occasions,
    today,
    calendar,
    timeOff,
    keyTypes,
    declinedAndCancelled,
    opened,
    openedDeciding,
    openedSteps,
    employed,
    outside,
    arrivalOutside,
    archived,
    typeNames,
    openedArrival,
    openedOccasion,
    offered,
    recordable,
    approverMay: may,
  } = loaderData;
  const [recording, setRecording] = useState(false);
  const [draft, setDraft] = useState<TimeOffDraft>(noDays);
  // What it starts with, for the extra days of what's Approved.
  const [start, setStart] = useState<TimeOffStart>();
  // Whether the next click on the calendar gives the last day.
  const [awaitingLast, setAwaitingLast] = useState(false);
  const stopRecording = useCallback(() => {
    setRecording(false);
    setDraft(noDays);
    setStart(undefined);
    setAwaitingLast(false);
  }, []);
  const openArrival = useOpening("arrival");
  // An Approver edits their Arrivals; on their own page, the Worker.
  const editing: ArrivalEditing = {
    role: decider === "decide" ? "approver" : own ? "worker" : undefined,
    archived,
    typeNames,
    calendar,
    today,
  };
  const openOccasion = useOpening("for");
  const editingOccasion: OccasionEditing = {
    role: editing.role,
    archived,
    offered,
    typeNames,
    worker: {
      startDate: employed.startDate,
      patterns: calendar.patterns ?? [],
      calendar,
      today,
    },
  };
  const itsFor = occasions.find(({ id }) => id === opened?.occasion?.id);
  const search = keepTeamSearch(useLocation().search);
  const [, setSearchParams] = useSearchParams();
  const open = useCallback(
    (id: string | undefined) =>
      setSearchParams(
        (params) => {
          if (id) params.set("timeoff", id);
          else params.delete("timeoff");
          return params;
        },
        { preventScrollReset: true },
      ),
    [setSearchParams],
  );
  const pickDay = (date: string, held?: string) => {
    if (!awaitingLast) {
      if (held) open(held);
      else if (recordable.length > 0) {
        setDraft({ firstDay: date, lastDay: date });
        setAwaitingLast(true);
      }
      return;
    }
    setDraft(({ firstDay }) =>
      date < firstDay
        ? { firstDay: date, lastDay: firstDay }
        : { firstDay, lastDay: date },
    );
    setAwaitingLast(false);
    setRecording(true);
  };
  const recordExtra = ({
    firstDay,
    lastDay,
    startsAfternoon,
    endsMorning,
  }: TimeOffSpan) => {
    if (!opened) return;
    const { typeId, arrivalId, occasionId } = opened;
    setStart({ typeId, arrivalId, occasionId, startsAfternoon, endsMorning });
    setDraft({ firstDay, lastDay });
    setAwaitingLast(false);
    setRecording(true);
    open(undefined);
  };
  const myTimeOf = (id?: string) =>
    `${sectionPaths.myTime}/${year}${id ? `?timeoff=${id}` : ""}`;

  // Deciding a request takes its card away, and the focus in it.
  const page = useFocusKept<HTMLDivElement>(
    requests
      .map((card) =>
        card.kind === "arrival" ? card.arrivalId : card.request.id,
      )
      .join(),
  );

  return (
    <div ref={page} tabIndex={-1} className="flex flex-col gap-6 outline-none">
      {own && (
        <p className="rounded-md border bg-muted/40 p-3 text-sm">
          This is you. Your requests aren’t yours to decide, and your Leave
          isn’t yours to record: another Approver does that. Ask for your own
          Time off on{" "}
          <Link to={myTimeOf()} className="font-medium underline">
            My time off
          </Link>
          .
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">{leaveYearsText(shown)}</p>
        {recordable.length > 0 && (
          <Button
            className="ml-auto"
            onClick={() => {
              setDraft(noDays);
              setAwaitingLast(false);
              setRecording(true);
            }}
          >
            Record Time off
          </Button>
        )}
      </div>
      <BalancesStrip
        balances={balances.filter((balance) => balance.year === year)}
        rolling={rollingCards}
        occasions={occasionCards}
        arrivals={arrivalCards}
        timeOff={timeOff}
        brokenLimits={brokenLimits}
        requirements={requirements}
        today={today}
        forApprover
        occasionActions={(id) => (
          <OccasionRowActions
            occasion={occasions.find((one) => one.id === id)}
            editing={editingOccasion}
            onOpen={openOccasion}
          />
        )}
        arrivalActions={(card) => (
          <ArrivalCardActions
            arrival={arrivals.find(({ id }) => id === card.arrivalId)}
            first={card.first}
            editing={editing}
            onOpen={openArrival}
          />
        )}
      />
      <OutsideNotes notes={outside} />
      <OutsideNotes
        notes={arrivalOutside}
        label="Outside an Arrival’s Window"
      />
      {requests.length > 0 && (
        <section aria-labelledby="to-decide" className="flex flex-col gap-3">
          <h2 id="to-decide" className="font-medium">
            To decide
          </h2>
          {requests.map((card) =>
            card.kind === "arrival" ? (
              <ArrivalRequestsCard
                key={card.arrivalId}
                card={card}
                workerName={worker.name}
              />
            ) : (
              <RequestCard
                key={card.request.id}
                request={card.request}
                workerName={worker.name}
              />
            ),
          )}
        </section>
      )}
      <UndecidedNotice />
      {awaitingLast && (
        <p className="flex items-center gap-2 text-sm" aria-live="polite">
          Recording from {shortDayText(draft.firstDay)}: click the last day.
          <Button size="sm" variant="ghost" onClick={stopRecording}>
            Never mind
          </Button>
        </p>
      )}
      <div className="-mb-3 flex">
        <LeaveYears
          shown={shown}
          before={yearBefore}
          after={yearAfter}
          pathOf={(to) => ({
            pathname: `${path}/${to}`,
            search,
          })}
          goesBy={
            byStartDate ? byStartDateText(employed.startDate, true) : undefined
          }
        />
      </div>
      <YearCalendar
        bounds={bounds}
        today={today}
        calendar={calendar}
        timeOff={timeOff}
        employed={employed}
        picked={
          awaitingLast || recording
            ? draft.firstDay
              ? { firstDay: draft.firstDay, lastDay: draft.lastDay }
              : undefined
            : undefined
        }
        onPickDay={pickDay}
      />
      <CalendarKey types={keyTypes} />
      <DeclinedAndCancelled timeOff={declinedAndCancelled} />
      <Dialog
        open={opened !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) open(undefined);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Time off</DialogTitle>
            <DialogDescription>
              {worker.name}’s Time off: what it is and what happened to it.
            </DialogDescription>
          </DialogHeader>
          {opened && (
            <TimeOffDetail
              key={opened.id}
              timeOff={opened}
              calendar={calendar}
              standing={timeOff}
              employed={employed}
              today={today}
              arrival={openingArrival(
                arrivals,
                opened.arrivalId,
                editing,
                openArrival,
              )}
              onChangeWhatFor={
                itsFor && mayChange(itsFor, editingOccasion)
                  ? () => openOccasion(itsFor.id)
                  : undefined
              }
              steps={openedSteps}
              onClose={() => open(undefined)}
              {...(may
                ? {
                    approver: {
                      may,
                      workerName: worker.name,
                      onOpen: open,
                      extending: openedCopy && {
                        request: openedCopy,
                        roles,
                        onRecord: recordable.some(
                          ({ id }) => id === opened.typeId,
                        )
                          ? recordExtra
                          : undefined,
                      },
                    },
                  }
                : {})}
            >
              {own ? (
                <p className="text-xs text-muted-foreground">
                  It’s yours, so another Approver decides it. Open it on{" "}
                  <Link to={myTimeOf(opened.id)} className="underline">
                    My time off
                  </Link>
                  .
                </p>
              ) : (
                openedDeciding && (
                  <Decide
                    key={opened.id}
                    requests={[{ ...opened, deciding: openedDeciding }]}
                    occasionVersion={opened.occasion?.version}
                    workerName={worker.name}
                  />
                )
              )}
            </TimeOffDetail>
          )}
        </DialogContent>
      </Dialog>
      <ArrivalDialog
        arrival={arrivals.find(({ id }) => id === openedArrival?.id)}
        history={openedArrival?.history ?? []}
        editing={editing}
        onClose={() => openArrival(undefined)}
      />
      <OccasionDialog
        occasion={occasions.find(({ id }) => id === openedOccasion?.id)}
        history={openedOccasion?.history ?? []}
        editing={editingOccasion}
        onClose={() => openOccasion(undefined)}
      />
      <Dialog
        open={recording}
        onOpenChange={(isOpen) => {
          if (!isOpen) stopRecording();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Time off</DialogTitle>
            <DialogDescription>
              For {worker.name}: what needs approval still passes its steps.
            </DialogDescription>
          </DialogHeader>
          {recording && (
            <TimeOffForm
              types={recordable}
              calendar={calendar}
              today={today}
              balances={balances}
              arrivals={arrivals}
              occasions={occasions}
              standing={timeOff}
              employed={employed}
              draft={draft}
              onDraftChange={setDraft}
              onDone={stopRecording}
              onCancel={stopRecording}
              recordingFor={worker.name}
              recordingSteps={toFollow && { steps: toFollow, roles }}
              start={start}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
