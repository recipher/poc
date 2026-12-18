/**
 * PROTOTYPE, throwaway. Three takes on the transcript:
 *
 * - A, Quiet: one status line while it looks things up, which then goes;
 *   the confirmation docks above the composer and leaves a one-line
 *   receipt. Changed only by a message.
 * - B, Steps: every lookup is a row, kept folded under the reply; the
 *   confirmation is a card in the transcript that changes in place.
 *   Changed only by a message.
 * - C, Cards: what was found shows as record cards with their links; the
 *   confirmation is a form the User can change before confirming.
 */
import {
  ArrowPathIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  EyeSlashIcon,
  XCircleIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Skeleton } from "@poc/ui/components/skeleton";
import { Spinner } from "@poc/ui/components/spinner";
import { cn } from "@poc/ui/lib/utils";
import { Link } from "react-router";

import { ReplyText } from "../reply-text.tsx";
import type {
  ProposalStatus,
  ShownProposal,
  ShownTurn,
  VariantProps,
} from "./prototype.tsx";
import { lastReply } from "./prototype.tsx";
import { workingDays } from "./scenes.ts";

type AssistantTurn = ShownTurn & { role: "assistant" };

export const variants: {
  key: string;
  name: string;
  Transcript: (props: VariantProps) => React.ReactNode;
  Dock?: (props: VariantProps) => React.ReactNode;
}[] = [
  {
    key: "A",
    name: "Quiet, docked confirm",
    Transcript: QuietTranscript,
    Dock: QuietDock,
  },
  { key: "B", name: "Steps, inline card", Transcript: StepsTranscript },
  {
    key: "C",
    name: "Record cards, editable form",
    Transcript: CardsTranscript,
  },
  {
    key: "D",
    name: "The pick: A with B's card",
    Transcript: PickTranscript,
  },
];

function Turns({
  turns,
  reply,
}: {
  turns: ShownTurn[];
  reply: (turn: AssistantTurn) => React.ReactNode;
}) {
  return (
    <ol className="flex flex-col gap-4">
      {turns.map((turn) =>
        turn.role === "user" ? (
          <li key={turn.key} className="flex flex-col items-end gap-1">
            <div className="max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm wrap-break-word whitespace-pre-wrap text-primary-foreground">
              {turn.text}
            </div>
          </li>
        ) : (
          <li key={turn.key} className="flex flex-col gap-2 text-sm">
            {reply(turn)}
          </li>
        ),
      )}
    </ol>
  );
}

function Cursor() {
  return (
    <span
      aria-hidden
      className="inline-block h-4 w-1.5 animate-pulse bg-foreground"
    />
  );
}

function TryAgain({
  children,
  onTryAgain,
}: {
  children: React.ReactNode;
  onTryAgain: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-xs text-destructive">
      <ExclamationTriangleIcon aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">{children}</span>
      <Button
        size="xs"
        variant="outline"
        className="cursor-pointer"
        onClick={onTryAgain}
      >
        <ArrowPathIcon className="size-4" /> Try again
      </Button>
    </div>
  );
}

const apps = (turn: AssistantTurn) => [
  ...new Set(
    turn.lookups
      .filter(({ outcome }) => outcome === "found")
      .map(({ app }) => app),
  ),
];

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/* ------------------------------------------------------------------ A */

function QuietTranscript({
  turns,
  onTryAgain,
  onConfirm,
  onCancel,
  card = false,
}: VariantProps & { card?: boolean }) {
  return (
    <Turns
      turns={turns}
      reply={(turn) => (
        <>
          {turn.phase === "looking" && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner className="size-4" />
              {turn.lookups.at(-1)?.doing}…
            </p>
          )}
          {turn.text && <ReplyText text={turn.text} />}
          {turn.phase === "writing" && <Cursor />}
          {turn.phase === "ended" && apps(turn).length > 0 && (
            <p className="text-xs text-muted-foreground">
              From {list.format(apps(turn))}
            </p>
          )}
          {turn.failed && (
            <TryAgain onTryAgain={onTryAgain}>
              The Assistant couldn’t finish.
            </TryAgain>
          )}
          {turn.proposal &&
            (card ? (
              <ConfirmCard
                proposal={turn.proposal}
                onConfirm={onConfirm}
                onCancel={onCancel}
              />
            ) : (
              <Receipt proposal={turn.proposal} />
            ))}
        </>
      )}
    />
  );
}

/** The pick: A's quiet lookups with B's confirmation card. */
function PickTranscript(props: VariantProps) {
  return <QuietTranscript {...props} card />;
}

/** One line in the transcript for an answered confirmation. */
function Receipt({ proposal }: { proposal: ShownProposal }) {
  const { status } = proposal;
  if (status === "proposed" || status === "doing" || status === "failed") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ClockIcon aria-hidden className="size-4" />
        Waiting for you to confirm, below
      </p>
    );
  }
  return (
    <p
      className={cn(
        "flex items-start gap-1.5 text-xs",
        status === "done" ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <StatusIcon status={status} />
      <span>
        {status === "done" && (
          <>
            Leave requested: {proposal.summary}.{" "}
            <Link to="/time" className="underline">
              See it in Time
            </Link>
          </>
        )}
        {status === "cancelled" &&
          `Cancelled: ${proposal.summary}. Nothing was requested.`}
        {status === "out of date" && (
          <>
            <s>{proposal.summary}</s> {proposal.reason}
          </>
        )}
      </span>
    </p>
  );
}

function QuietDock({ turns, onConfirm, onCancel }: VariantProps) {
  const proposal = lastReply(turns)?.proposal;
  if (!proposal || !["proposed", "doing", "failed"].includes(proposal.status)) {
    return null;
  }
  const doing = proposal.status === "doing";
  return (
    <div
      role="group"
      aria-label={`Confirm: ${proposal.action}`}
      className="flex flex-col gap-2 border-b bg-muted/50 px-3 py-2.5 text-sm"
    >
      <div>
        <p className="text-xs text-muted-foreground">
          {proposal.action} in {proposal.app}?
        </p>
        <p className="font-medium">{proposal.summary}</p>
      </div>
      {proposal.status === "failed" && (
        <p role="alert" className="text-xs text-destructive">
          {proposal.reason}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          className="cursor-pointer"
          disabled={doing}
          onClick={() => onConfirm(proposal.id)}
        >
          {doing ? (
            <>
              <Spinner className="size-4" /> Asking Time…
            </>
          ) : proposal.status === "failed" ? (
            "Try again"
          ) : (
            "Confirm"
          )}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="cursor-pointer"
          disabled={doing}
          onClick={() => onCancel(proposal.id)}
        >
          Cancel
        </Button>
        <span className="flex-1 text-right text-xs text-muted-foreground">
          To change it, say so below
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ B */

function StepsTranscript({
  turns,
  onConfirm,
  onCancel,
  onTryAgain,
}: VariantProps) {
  return (
    <Turns
      turns={turns}
      reply={(turn) => (
        <>
          {turn.lookups.length > 0 &&
            (turn.phase === "looking" ? (
              <Steps turn={turn} />
            ) : (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">
                  Looked in{" "}
                  {list.format([
                    ...new Set(turn.lookups.map(({ app }) => app)),
                  ])}
                  {turn.lookups.some(({ outcome }) => outcome === "failed") &&
                    " (one didn’t answer)"}
                </summary>
                <div className="pt-1.5">
                  <Steps turn={turn} />
                </div>
              </details>
            ))}
          {turn.text && <ReplyText text={turn.text} />}
          {turn.phase === "writing" && <Cursor />}
          {turn.failed && (
            <TryAgain onTryAgain={onTryAgain}>
              The Assistant couldn’t finish.
            </TryAgain>
          )}
          {turn.proposal && (
            <ConfirmCard
              proposal={turn.proposal}
              onConfirm={onConfirm}
              onCancel={onCancel}
            />
          )}
        </>
      )}
    />
  );
}

function Steps({ turn }: { turn: AssistantTurn }) {
  return (
    <ul className="flex flex-col gap-1 border-l-2 pl-2.5 text-xs text-muted-foreground">
      {turn.lookups.map((lookup, index) => (
        <li key={index} className="flex items-start gap-1.5">
          {lookup.state === "running" ? (
            <Spinner className="size-4 shrink-0" />
          ) : lookup.outcome === "found" ? (
            <CheckIcon aria-hidden className="size-4 shrink-0" />
          ) : lookup.outcome === "refused" ? (
            <EyeSlashIcon aria-hidden className="size-4 shrink-0" />
          ) : (
            <ExclamationTriangleIcon
              aria-hidden
              className="size-4 shrink-0 text-destructive"
            />
          )}
          <span>
            <span className="font-medium text-foreground">{lookup.app}</span>{" "}
            {lookup.state === "running" ? `${lookup.doing}…` : lookup.done}
          </span>
        </li>
      ))}
    </ul>
  );
}

const statusLabel: Record<ProposalStatus, string> = {
  proposed: "To confirm",
  doing: "Asking Time…",
  done: "Requested",
  cancelled: "Cancelled",
  failed: "Not requested",
  "out of date": "Out of date",
};

function StatusIcon({ status }: { status: ProposalStatus }) {
  if (status === "done") {
    return (
      <CheckCircleIcon aria-hidden className="size-4 shrink-0 text-green-600" />
    );
  }
  if (status === "cancelled") {
    return <XCircleIcon aria-hidden className="size-4 shrink-0" />;
  }
  return <ClockIcon aria-hidden className="size-4 shrink-0" />;
}

function StatusBadge({ status }: { status: ProposalStatus }) {
  return (
    <Badge
      variant={
        status === "done"
          ? "default"
          : status === "failed"
            ? "destructive"
            : status === "proposed" || status === "doing"
              ? "secondary"
              : "outline"
      }
    >
      {statusLabel[status]}
    </Badge>
  );
}

function ConfirmCard({
  proposal,
  onConfirm,
  onCancel,
}: {
  proposal: ShownProposal;
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const { status } = proposal;
  const open =
    status === "proposed" || status === "doing" || status === "failed";
  return (
    <div
      role="group"
      aria-label={`${proposal.action}: ${statusLabel[status]}`}
      className={cn(
        "flex flex-col gap-2 rounded-lg border p-3",
        open ? "border-primary/40 bg-primary/5" : "bg-muted/40",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="flex-1 text-xs text-muted-foreground">
          {proposal.action} · {proposal.app}
        </span>
        <StatusBadge status={status} />
      </div>
      <p
        className={cn(
          "font-medium",
          (status === "cancelled" || status === "out of date") &&
            "text-muted-foreground line-through",
        )}
      >
        {proposal.summary}
      </p>
      {proposal.reason && (
        <p
          role={status === "failed" ? "alert" : undefined}
          className={cn(
            "text-xs",
            status === "failed" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {proposal.reason}
        </p>
      )}
      {status === "done" && (
        <Link to="/time" className="flex items-center gap-1 text-xs underline">
          See it in Time <ArrowRightIcon className="size-4" />
        </Link>
      )}
      {open && (
        <>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1 cursor-pointer"
              disabled={status === "doing"}
              onClick={() => onConfirm(proposal.id)}
            >
              {status === "doing" ? (
                <>
                  <Spinner className="size-4" /> Asking Time…
                </>
              ) : status === "failed" ? (
                "Try again"
              ) : (
                "Confirm"
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 cursor-pointer"
              disabled={status === "doing"}
              onClick={() => onCancel(proposal.id)}
            >
              Cancel
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Nothing is requested until you confirm. To change it, tell the
            Assistant.
          </p>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ C */

function CardsTranscript({
  turns,
  onConfirm,
  onCancel,
  onEdit,
  onTryAgain,
}: VariantProps) {
  return (
    <Turns
      turns={turns}
      reply={(turn) => (
        <>
          {turn.plain && <ReplyText text={turn.plain} />}
          {turn.phase === "writing" && <Cursor />}
          {turn.lookups.map((lookup, index) =>
            lookup.state === "running" ? (
              <div
                key={index}
                className="flex flex-col gap-1.5 rounded-lg border p-2.5"
              >
                <span className="text-xs text-muted-foreground">
                  {lookup.app} · {lookup.doing}…
                </span>
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : lookup.outcome === "failed" ? (
              <TryAgain key={index} onTryAgain={onTryAgain}>
                {lookup.done}.
              </TryAgain>
            ) : lookup.outcome === "refused" ? (
              <p
                key={index}
                className="flex items-center gap-1.5 text-xs text-muted-foreground"
              >
                <EyeSlashIcon aria-hidden className="size-4" />
                {lookup.app}: {lookup.done}
              </p>
            ) : lookup.found ? (
              <RecordCard key={index} app={lookup.app} {...lookup.found} />
            ) : null,
          )}
          {turn.proposal && (
            <ConfirmForm
              proposal={turn.proposal}
              onConfirm={onConfirm}
              onCancel={onCancel}
              onEdit={onEdit}
            />
          )}
        </>
      )}
    />
  );
}

function RecordCard({
  app,
  kind,
  title,
  detail,
  href,
}: {
  app: string;
  kind: string;
  title: string;
  detail: string;
  href?: string;
}) {
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted-foreground">
          {kind} · {app}
        </span>
        <span className="truncate font-medium">{title}</span>
        <span className="truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      {href && <ArrowRightIcon aria-hidden className="size-4 shrink-0" />}
    </>
  );
  const className = "flex items-center gap-2 rounded-lg border p-2.5";
  return href ? (
    <Link to={href} className={cn(className, "hover:bg-muted")}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

const field =
  "h-8 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-60";

function ConfirmForm({
  proposal,
  onConfirm,
  onCancel,
  onEdit,
}: {
  proposal: ShownProposal;
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
  onEdit: VariantProps["onEdit"];
}) {
  const { status, id } = proposal;
  if (status === "done") {
    return (
      <RecordCard
        app={proposal.app}
        kind="Leave · Requested"
        title={proposal.summary}
        detail="Waiting for your Approver"
        href="/time"
      />
    );
  }
  const open = status === "proposed" || status === "failed";
  const days = workingDays(proposal.from, proposal.to);
  return (
    <form
      aria-label={`${proposal.action}: ${statusLabel[status]}`}
      className={cn(
        "flex flex-col gap-2 rounded-lg border p-3",
        open || status === "doing" ? "border-primary/40" : "bg-muted/40",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(id);
      }}
    >
      <div className="flex items-center gap-2">
        <span className="flex-1 font-medium">
          {proposal.action} in {proposal.app}
        </span>
        <StatusBadge status={status} />
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Leave type
        <select
          className={field}
          disabled={!open}
          value={proposal.leaveType}
          onChange={(event) => onEdit(id, { leaveType: event.target.value })}
        >
          <option>Annual leave</option>
          <option>Unpaid leave</option>
          <option>Time off in lieu</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          From
          <input
            type="date"
            className={field}
            disabled={!open}
            value={proposal.from}
            onChange={(event) => onEdit(id, { from: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          To
          <input
            type="date"
            className={field}
            disabled={!open}
            value={proposal.to}
            min={proposal.from}
            onChange={(event) => onEdit(id, { to: event.target.value })}
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {days} working {days === 1 ? "day" : "days"}
      </p>
      {proposal.reason && (
        <p
          role={status === "failed" ? "alert" : undefined}
          className={cn(
            "text-xs",
            status === "failed" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {proposal.reason}
        </p>
      )}
      {(open || status === "doing") && (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="cursor-pointer"
            disabled={status === "doing"}
            onClick={() => onCancel(id)}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            className="cursor-pointer"
            disabled={status === "doing" || days === 0}
          >
            {status === "doing" ? (
              <>
                <Spinner className="size-4" /> Asking Time…
              </>
            ) : status === "failed" ? (
              "Try again"
            ) : (
              `Request ${days} ${days === 1 ? "day" : "days"}`
            )}
          </Button>
        </div>
      )}
    </form>
  );
}
