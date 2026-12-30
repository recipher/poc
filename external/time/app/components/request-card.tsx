import { Button } from "@poc/ui/components/button";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useId, useState } from "react";
import { useFetcher } from "react-router";

import { approversText, whyNotText } from "../lib/approval-steps";
import type { Approving } from "../lib/approving";
import type {
  DecisionCard,
  RequestToDecideCard,
  RequestToDecideView,
} from "../lib/requests-to-decide.server";
import { shortDayText } from "../lib/days";
import { occasionLineText } from "../lib/occasion-figures";
import { whatForHeading, whatForText } from "../lib/occasions";
import { spanText } from "../lib/time-off";
import { DayColumns } from "./day-columns";
import {
  mostReasonCharacters,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { typeColour } from "../lib/type-colours";

function Asked({ request }: { request: RequestToDecideView }) {
  const { itsFor } = request;
  return (
    <>
      <div className="flex flex-col gap-1">
        {itsFor && (
          <p className="text-base font-medium">{whatForHeading(itsFor)}</p>
        )}
        <p
          className={cn(
            "flex items-center gap-2",
            itsFor ? "text-muted-foreground" : "text-base font-medium",
          )}
        >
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
          Asks for <strong className="font-semibold">{request.daysText}</strong>
          , {spanText({ ...request, lastDay: request.lastDay! })}
        </p>
        {request.notCounted && (
          <p className="text-muted-foreground">{request.notCounted}</p>
        )}
        {request.daysOffBeside && <p>{request.daysOffBeside}</p>}
      </div>
      <DayColumns
        days={request.columns}
        unit={request.unit}
        colour={request.colour}
      />
    </>
  );
}

function AgreesTo({ approving }: { approving: Approving }) {
  const id = useId();
  const { agrees, left, notes, notKnown } = approving;
  const some = agrees.length > 0;
  return (
    <div
      role="group"
      aria-labelledby={id}
      className={cn(
        "flex flex-col gap-1 rounded-md border p-3",
        some ? "border-amber-500/50 bg-amber-500/5" : "bg-muted/40",
      )}
    >
      <p
        id={id}
        className={cn(
          "font-medium",
          some && "text-amber-700 dark:text-amber-400",
        )}
      >
        {some
          ? `${agrees.length} ${agrees.length === 1 ? "thing" : "things"} approving it agrees to`
          : notKnown
            ? "Not known yet"
            : "Within what they have"}
      </p>
      {some && (
        <ul className="list-disc pl-4">
          {agrees.map(({ line, means }) => (
            <li key={line}>
              {line}
              {means && <strong className="font-bold"> · {means}</strong>}
            </li>
          ))}
        </ul>
      )}
      {[...left, ...notes].map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}

/**
 * The Worker's others of the Type, for a request of one that gives a fresh
 * amount each time: whether it's more of any with the same Case, or, where
 * either has none, the same day, and the rest folded, each by what it's for.
 */
function Beside({
  itsFor,
}: {
  itsFor: NonNullable<RequestToDecideView["itsFor"]>;
}) {
  const { same, others } = itsFor;
  return (
    <>
      {same.length > 0 && (
        <p>
          Is this new, or more of{" "}
          {same
            .map(
              (row) =>
                `the one from ${shortDayText(row.date)} (${occasionLineText(row)})`,
            )
            .join(" or ")}
          ? If it’s the same, decline it and ask them to choose that one.
        </p>
      )}
      {others.length > 0 && (
        <details className="text-muted-foreground">
          <summary className="cursor-pointer">
            {others.length} {others.length === 1 ? "other" : "others"} of this
            Type
          </summary>
          <ul className="pl-4 text-xs">
            {others.map((row) => (
              <li key={row.occasionId}>
                {whatForText(row)}: {occasionLineText(row)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/**
 * Who else of the Account is off then, tinted at half the Account, never a
 * bar.
 */
function WhoElse({ clash }: { clash: RequestToDecideView["clash"] }) {
  if (!clash) return null;
  return (
    <div className="flex flex-col gap-1">
      <p
        className={cn(
          clash.tinted
            ? "font-medium text-amber-700 dark:text-amber-400"
            : "text-muted-foreground",
        )}
      >
        {clash.sentence}
      </p>
      {clash.others.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          {clash.others.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A request, on a card of its own or its Arrival's. */
function RequestBody({ request }: { request: RequestToDecideView }) {
  return (
    <>
      <Asked request={request} />
      <AgreesTo approving={request.approving} />
      {request.itsFor && <Beside itsFor={request.itsFor} />}
      <WhoElse clash={request.clash} />
    </>
  );
}

/**
 * A Requested request as a card in Team, the same whatever its Type: what's
 * asked, everything approving agrees to with what's left before and after,
 * who else of the Account is off then, and Approve and Decline, or why the
 * User can't.
 */
export function RequestCard({
  request,
  workerName,
}: {
  request: RequestToDecideCard;
  workerName: string;
}) {
  const dates = spanText({ ...request, lastDay: request.lastDay! });
  return (
    <article
      aria-label={`${request.typeName}, ${dates}`}
      className="flex flex-col gap-3 rounded-lg border p-4 text-sm"
    >
      <RequestBody request={request} />
      <Decide
        requests={[request]}
        occasionVersion={request.itsFor?.version}
        workerName={workerName}
      />
    </article>
  );
}

/**
 * Everything Requested for one Arrival, of any Type, on one card: each
 * as on a card of its own, and, when there are several, its own Approve and
 * Decline beside "Approve all" and "Decline all", which decide each the User
 * may, as its own Time off, never overriding its step. While none of
 * the Arrival's leave is Approved, it says when approving any of it
 * accepts the Arrival too.
 */
export function ArrivalRequestsCard({
  card,
  workerName,
}: {
  card: Extract<DecisionCard, { kind: "arrival" }>;
  workerName: string;
}) {
  const several = card.requests.length > 1;
  const theirs = card.requests.filter(
    ({ deciding }) => deciding.passing.may === "pass",
  );
  // One line for all where none is theirs, for one reason.
  const noneWhy = new Set(
    card.requests.map(({ deciding: { passing, waitsFor } }) =>
      passing.may === "nothing" ? whyNotText(passing.why, waitsFor) : undefined,
    ),
  );
  const together = several && noneWhy.size === 1 && !noneWhy.has(undefined);
  return (
    <article
      aria-label={`Leave for ${card.arrival}`}
      className="flex flex-col gap-3 rounded-lg border p-4 text-sm"
    >
      <p className="text-base font-medium">
        {workerName} asks for leave: {card.arrival}
      </p>
      <ul className="flex flex-col gap-3">
        {card.requests.map((request) => {
          const dates = spanText({ ...request, lastDay: request.lastDay! });
          return (
            <li
              key={request.id}
              aria-label={`${request.typeName}, ${dates}`}
              className="flex flex-col gap-3 border-t pt-3"
            >
              <RequestBody request={request} />
              {several && !together && (
                <Decide requests={[request]} workerName={workerName} />
              )}
            </li>
          );
        })}
      </ul>
      {card.accepts && (
        <p className="text-muted-foreground">
          None of this Arrival’s leave is Approved yet: approving{" "}
          {card.accepts === "some"
            ? "some of it"
            : several
              ? "any of it"
              : "it"}{" "}
          accepts the Arrival too, so check any certificate first. Time doesn’t
          keep it.
        </p>
      )}
      {(!several || together || theirs.length > 1) && (
        <div className="border-t pt-3">
          <Decide
            requests={theirs.length > 1 ? theirs : card.requests.slice(0, 1)}
            all={theirs.length === card.requests.length}
            workerName={workerName}
          />
        </div>
      )}
    </article>
  );
}

/** The fetcher "Approve all" and "Decline all" share with their notice. */
const decideAllKey = "decide-all";

/**
 * Which requests "Approve all" or "Decline all" couldn't decide, as
 * they'd changed or been Cancelled or decided meanwhile, said where the page stays,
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
 * What the User may do with the Approval step a request is at: Approve, in
 * one click, carrying no reason; or Decline, with an optional reason the
 * Worker reads and the History keeps. Where the step doesn't name them it
 * says why they can't, and an Administrator may override it, approving or
 * declining with a reason. It's for one request, or, as "Approve all" and
 * "Decline all", for each of `requests`, all theirs to pass: `all` says
 * whether they're all there are. It sends what each was shown as (`shown`),
 * so deciding one that has changed is refused. One for an Occasion sends the
 * version of it shown too (`occasionVersion`), so approving is stopped where
 * that has changed.
 */
export function Decide({
  requests,
  all = true,
  occasionVersion,
  workerName,
}: {
  requests: readonly Pick<RequestToDecideCard, "id" | "shown" | "deciding">[];
  all?: boolean;
  occasionVersion?: number | undefined;
  workerName: string;
}) {
  const several = requests.length > 1;
  const fetcher = useFetcher<TimeOffFormResult>(
    several ? { key: decideAllKey } : undefined,
  );
  const { step, waitsFor, passing } = requests[0]!.deciding;
  // The form open, for the step it was opened at alone: once that's passed,
  // the next has its own.
  const [opened, setOpened] = useState<{
    form: "decline" | "override";
    step: number | undefined;
  }>();
  const form = opened?.step === step ? opened?.form : undefined;
  const open = (form: "decline" | "override") => setOpened({ form, step });
  const close = () => setOpened(undefined);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const error = result && "errors" in result ? result.errors.form : undefined;
  const busy = fetcher.state !== "idle";
  const which = several ? (all ? " all" : ` ${requests.length}`) : "";
  return (
    <fetcher.Form method="post" className="flex flex-col gap-2">
      {several ? (
        <>
          <input type="hidden" name="intent" value="decide-time-offs" />
          <input
            type="hidden"
            name="ids"
            value={requests.map(({ id }) => id).join(",")}
          />
        </>
      ) : (
        <>
          <input type="hidden" name="intent" value="decide-time-off" />
          <input type="hidden" name="id" value={requests[0]?.id} />
          {occasionVersion !== undefined && (
            <input
              type="hidden"
              name="occasionVersion"
              value={occasionVersion}
            />
          )}
        </>
      )}
      <input
        type="hidden"
        name="shown"
        value={requests.map(({ shown }) => shown).join(",")}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {passing.may === "nothing" ? (
        <p className="text-xs text-muted-foreground">
          {whyNotText(passing.why, waitsFor)}
        </p>
      ) : passing.may === "override" && form !== "override" ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-xs text-muted-foreground">
            {whyNotText(passing.why, waitsFor)}
          </p>
          <Button
            size="sm"
            type="button"
            variant="outline"
            onClick={() => open("override")}
          >
            Override…
          </Button>
        </div>
      ) : passing.may === "override" ? (
        <Why
          heading={`Override the step for ${approversText(waitsFor)}`}
          label="Reason"
          hint={`${workerName} will read it, as will everyone who sees the request.`}
          onClose={close}
        >
          <Button
            size="sm"
            type="submit"
            name="decision"
            value="approve"
            disabled={busy}
          >
            Approve it
          </Button>
          <Button
            size="sm"
            variant="destructive"
            type="submit"
            name="decision"
            value="decline"
            disabled={busy}
          >
            Decline the request
          </Button>
        </Why>
      ) : form === "decline" ? (
        <Why
          label={`Why, for ${workerName} to read`}
          hint="Optional. It shows in the History."
          onClose={close}
        >
          <Button
            size="sm"
            variant="destructive"
            type="submit"
            name="decision"
            value="decline"
            disabled={busy}
          >
            {several
              ? all
                ? "Decline them all"
                : `Decline ${requests.length}`
              : "Decline it"}
          </Button>
        </Why>
      ) : (
        <div className="flex gap-2">
          <Button
            size="sm"
            type="submit"
            name="decision"
            value="approve"
            disabled={busy}
          >
            Approve{which}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            onClick={() => open("decline")}
          >
            Decline{which}
          </Button>
        </div>
      )}
    </fetcher.Form>
  );
}

/** A reason to type, with the buttons that send it and "Never mind". */
function Why({
  heading,
  label,
  hint,
  onClose,
  children,
}: {
  heading?: string;
  label: string;
  hint: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const fieldId = useId();
  return (
    <div className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3">
      {heading && <p className="font-medium">{heading}</p>}
      <label htmlFor={fieldId} className="text-sm font-medium">
        {label}
      </label>
      <p id={`${fieldId}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
      <Textarea
        id={fieldId}
        name="reason"
        rows={2}
        maxLength={mostReasonCharacters}
        aria-describedby={`${fieldId}-hint`}
        autoFocus
      />
      <div className="flex flex-wrap gap-2">
        {children}
        <Button size="sm" type="button" variant="ghost" onClick={onClose}>
          Never mind
        </Button>
      </div>
    </div>
  );
}
