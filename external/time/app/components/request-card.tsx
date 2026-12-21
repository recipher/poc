import { Button } from "@poc/ui/components/button";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";
import { useFetcher } from "react-router";

import type {
  DecisionCard,
  RequestToDecideView,
} from "../lib/requests-to-decide.server";
import { spanText } from "../lib/time-off";
import { DayColumns } from "./day-columns";
import {
  mostReasonCharacters,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { typeColour } from "../lib/type-colours";
import type { Decider } from "../lib/decider";

/** What a request the User can't decide says instead of its buttons. */
function NotYours({ decider }: { decider: Exclude<Decider, "decide"> }) {
  return (
    <p className="text-xs text-muted-foreground">
      {decider === "own"
        ? "It’s yours, so another Approver decides it."
        : "You can’t decide this: another Approver can."}
    </p>
  );
}

/**
 * A Requested request as a card in Team: its Type, dates and days, what it
 * leaves of the Balance with any shortfall, who else of the Account is
 * off then (tinted at half the Account, never a bar), and Approve and
 * Decline, or why the User can't.
 */
export function RequestCard({
  request,
  workerName,
  decider,
}: {
  request: RequestToDecideView;
  workerName: string;
  decider: Decider;
}) {
  const dates = spanText({ ...request, lastDay: request.lastDay! });
  return (
    <article
      aria-label={`${request.typeName}, ${dates}`}
      className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4 text-sm"
    >
      <div className="flex flex-col gap-0.5">
        <p className="flex items-center gap-2 font-medium">
          <span
            aria-hidden
            className={cn(
              "size-2.5 rounded-full",
              typeColour(request.colour).solid,
            )}
          />
          {request.typeName}
        </p>
        <p>
          {dates}
          <span className="text-muted-foreground">
            {" · "}
            {request.daysText}
          </span>
        </p>
        {request.arrival && <p>{request.arrival}</p>}
      </div>
      <DayColumns
        days={request.columns}
        unit={request.unit}
        colour={request.colour}
      />
      <RequestLines request={request} />
      {decider === "decide" ? (
        <Decide ids={[request.id]} workerName={workerName} />
      ) : (
        <NotYours decider={decider} />
      )}
    </article>
  );
}

/**
 * What a request leaves, with any shortfall, the carried days it uses,
 * its warnings, then the Limits its Block breaks, in bold that approving
 * it agrees to each, and who else of the Account is off then (tinted at half
 * the Account, never a bar).
 */
function RequestLines({ request }: { request: RequestToDecideView }) {
  return (
    <>
      <div className="flex flex-col gap-1">
        {request.counts ? (
          request.leaves.map((line) => (
            <p
              key={line}
              className={cn(
                request.warnings.length > 0
                  ? "font-medium text-amber-700 dark:text-amber-400"
                  : "text-muted-foreground",
              )}
            >
              {line}
            </p>
          ))
        ) : (
          <p className="text-muted-foreground">
            {request.typeName} doesn’t count against an Entitlement.
          </p>
        )}
        {request.carriedUsed.map((line) => (
          <p key={line} className="text-muted-foreground">
            {line}
          </p>
        ))}
        {request.warnings.map((warning) => (
          <p
            key={warning}
            className="font-medium text-amber-700 dark:text-amber-400"
          >
            {warning}
          </p>
        ))}
        {request.brokenLimits.map((line) => (
          <p
            key={line}
            className="font-medium text-amber-700 dark:text-amber-400"
          >
            {line}
            <strong className="font-bold"> · approving it agrees to it</strong>
          </p>
        ))}
      </div>
      {request.clash && (
        <div className="flex flex-col gap-1">
          <p
            className={cn(
              request.clash.tinted
                ? "font-medium text-amber-700 dark:text-amber-400"
                : "text-muted-foreground",
            )}
          >
            {request.clash.sentence}
          </p>
          {request.clash.others.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
              {request.clash.others.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

/** A request's colour dot and Type. */
function TypeName({ request }: { request: RequestToDecideView }) {
  return (
    <span className="flex items-center gap-2 font-medium">
      <span
        aria-hidden
        className={cn(
          "size-2.5 rounded-full",
          typeColour(request.colour).solid,
        )}
      />
      {request.typeName}
    </span>
  );
}

/**
 * Everything Requested for one Arrival, of any Type, on one card: each
 * with its dates, count, what it leaves and its warnings, and, when
 * there are several, its own Approve and Decline beside "Approve all"
 * and "Decline all", which decide each as its own Time off. While none of
 * the Arrival's leave is Approved, it says approving accepts the Arrival
 * too.
 */
export function ArrivalRequestsCard({
  card,
  workerName,
  decider,
}: {
  card: Extract<DecisionCard, { kind: "arrival" }>;
  workerName: string;
  decider: Decider;
}) {
  const several = card.requests.length > 1;
  return (
    <article
      aria-label={`Leave for ${card.arrival}`}
      className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4 text-sm"
    >
      <p className="font-medium">
        {workerName} asks for leave: {card.arrival}
      </p>
      <ul className="flex flex-col gap-3">
        {card.requests.map((request) => {
          const dates = spanText({ ...request, lastDay: request.lastDay! });
          return (
            <li
              key={request.id}
              aria-label={`${request.typeName}, ${dates}`}
              className="flex flex-col gap-2 border-t border-amber-500/30 pt-3"
            >
              <div className="flex flex-col gap-0.5">
                <TypeName request={request} />
                <p>
                  {dates}
                  <span className="text-muted-foreground">
                    {" · "}
                    {request.daysText}
                  </span>
                </p>
              </div>
              <DayColumns
                days={request.columns}
                unit={request.unit}
                colour={request.colour}
              />
              <RequestLines request={request} />
              {several && decider === "decide" && (
                <Decide ids={[request.id]} workerName={workerName} />
              )}
            </li>
          );
        })}
      </ul>
      {card.accepts && (
        <p className="text-muted-foreground">
          None of this Arrival’s leave is Approved yet: approving{" "}
          {several ? "any of it" : "it"} accepts the Arrival too, so check any
          certificate first. Time doesn’t keep it.
        </p>
      )}
      <div className="border-t border-amber-500/30 pt-3">
        {decider === "decide" ? (
          <Decide
            ids={card.requests.map(({ id }) => id)}
            workerName={workerName}
          />
        ) : (
          <NotYours decider={decider} />
        )}
      </div>
    </article>
  );
}

/** The fetcher "Approve all" and "Decline all" share with their notice. */
const decideAllKey = "decide-all";

/**
 * Which requests "Approve all" or "Decline all" couldn't decide, as
 * they'd been Cancelled or decided meanwhile, said where the page stays,
 * since their card may be gone.
 */
export function UndecidedNotice() {
  const fetcher = useFetcher<TimeOffFormResult>({ key: decideAllKey });
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const undecided = result && "ok" in result ? result.undecided : undefined;
  if (!undecided?.length) return null;
  return (
    <div
      role="status"
      className="rounded-md border border-amber-500/50 bg-amber-500/5 p-3 text-sm font-medium text-amber-700 dark:text-amber-400"
    >
      {undecided.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/**
 * Approve, in one click, carrying no reason; or Decline, with an optional
 * reason the Worker reads and the History keeps: for one request, or, as
 * "Approve all" and "Decline all", for each of `ids`.
 */
export function Decide({
  ids,
  workerName,
}: {
  ids: readonly string[];
  workerName: string;
}) {
  const fieldId = useId();
  const all = ids.length > 1;
  const fetcher = useFetcher<TimeOffFormResult>(
    all ? { key: decideAllKey } : undefined,
  );
  const [declining, setDeclining] = useState(false);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const error = result && "errors" in result ? result.errors.form : undefined;
  const busy = fetcher.state !== "idle";
  return (
    <fetcher.Form method="post" className="flex flex-col gap-2">
      {all ? (
        <>
          <input type="hidden" name="intent" value="decide-time-offs" />
          <input type="hidden" name="ids" value={ids.join(",")} />
        </>
      ) : (
        <>
          <input type="hidden" name="intent" value="decide-time-off" />
          <input type="hidden" name="id" value={ids[0]} />
        </>
      )}
      {declining ? (
        <div className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3">
          <label htmlFor={fieldId} className="text-sm font-medium">
            Why, for {workerName} to read
          </label>
          <p className="text-xs text-muted-foreground">
            Optional. It shows in the History.
          </p>
          <Textarea
            id={fieldId}
            name="reason"
            rows={2}
            maxLength={mostReasonCharacters}
            autoFocus
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="destructive"
              type="submit"
              name="decision"
              value="decline"
              disabled={busy}
            >
              {all ? "Decline them all" : "Decline it"}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="ghost"
              onClick={() => setDeclining(false)}
            >
              Never mind
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            size="sm"
            type="submit"
            name="decision"
            value="approve"
            disabled={busy}
          >
            {all ? "Approve all" : "Approve"}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            onClick={() => setDeclining(true)}
          >
            {all ? "Decline all" : "Decline"}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fetcher.Form>
  );
}
