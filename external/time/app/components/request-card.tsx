import { Button } from "@poc/ui/components/button";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";
import { useFetcher } from "react-router";

import { daysText } from "../lib/policies";
import type { RequestToDecideView } from "../lib/requests-to-decide.server";
import { spanText } from "../lib/time-off";
import {
  mostReasonCharacters,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { typeColour } from "../lib/type-colours";

/**
 * Who may decide a request on this page: the User (`decide`), or, on
 * their own page, someone else (`own`), or neither.
 */
export type Decider = "decide" | "own" | "neither";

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
            {daysText(request.days ?? 0)}
          </span>
        </p>
      </div>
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
      {decider === "decide" ? (
        <Decide id={request.id} workerName={workerName} />
      ) : (
        <NotYours decider={decider} />
      )}
    </article>
  );
}

/**
 * Approve, in one click, carrying no reason; or Decline, with an optional
 * reason the Worker reads and the History keeps.
 */
export function Decide({ id, workerName }: { id: string; workerName: string }) {
  const fieldId = useId();
  const fetcher = useFetcher<TimeOffFormResult>();
  const [declining, setDeclining] = useState(false);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const error = result && "errors" in result ? result.errors.form : undefined;
  const busy = fetcher.state !== "idle";
  return (
    <fetcher.Form method="post" className="flex flex-col gap-2">
      <input type="hidden" name="intent" value="decide-time-off" />
      <input type="hidden" name="id" value={id} />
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
              Decline it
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
            Approve
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            onClick={() => setDeclining(true)}
          >
            Decline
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
