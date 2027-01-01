import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { appLabel } from "@poc/chrome/apps";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import type { Tone } from "@poc/ui/lib/tone";
import { cn } from "@poc/ui/lib/utils";
import { useId, useLayoutEffect, useRef } from "react";

import type { Confirmable, Proposal } from "../index.ts";
import { linkClassName, ShellLink } from "./shell-link.tsx";

export const proposalHeading = ({ action, app }: Proposal) =>
  `${action} · ${appLabel(app)}`;

export interface ProposalReading {
  badge: string;
  tone: Tone;
  line?: string;
  alert: boolean;
  struck: boolean;
  look?: { to: string; label: string };
  signIn: boolean;
  confirms?: { proposal: Confirmable; as: "Confirm" | "Try again" };
}

const plain = { alert: false, struck: false, signIn: false };

export function proposalReading(proposal: Proposal): ProposalReading {
  const app = appLabel(proposal.app);
  switch (proposal.state) {
    case "to confirm":
      return {
        ...plain,
        badge: "To confirm",
        tone: "progress",
        line: "Nothing is requested until you confirm. To change it, tell the Assistant.",
        confirms: { proposal, as: "Confirm" },
      };
    case "asking":
      return { ...plain, badge: `Asking ${app}…`, tone: "progress" };
    case "done":
      return {
        ...plain,
        badge: "Requested",
        tone: "progress",
        line: "Requested.",
        look: { to: proposal.link, label: `See it in ${app}` },
      };
    case "cancelled":
      return {
        ...plain,
        badge: "Cancelled",
        tone: "neutral",
        line: "Nothing was requested.",
        struck: true,
      };
    case "unknown":
      return {
        ...plain,
        badge: "Couldn’t tell",
        tone: "warning",
        line: `Couldn’t tell whether it was requested: ${app} didn’t give a clear answer. Check in ${app} before you try again.`,
        alert: true,
        look: { to: proposal.link, label: `Check in ${app}` },
        ...(proposal.retriable && { confirms: { proposal, as: "Try again" } }),
      };
    case "not done":
      return notDone(proposal, app);
    case "out of date":
      return outOfDate(proposal);
  }
}

function notDone(
  proposal: Extract<Proposal, { state: "not done" }>,
  app: string,
): ProposalReading {
  const reading = {
    ...plain,
    badge: "Not requested",
    tone: "critical" as const,
    alert: true,
  };
  switch (proposal.why) {
    case "refused":
      return { ...reading, line: `Not requested. ${proposal.reason}`.trim() };
    case "unavailable":
      return {
        ...reading,
        line: `Not requested: ${app} isn’t available just now.`,
        ...(proposal.retriable && { confirms: { proposal, as: "Try again" } }),
      };
    case "signed out":
      return {
        ...reading,
        line: "Not requested: you’re signed out.",
        signIn: true,
      };
    case "cannot":
      return { ...reading, line: `Not requested: ${app} can’t do this now.` };
  }
}

function outOfDate(
  proposal: Extract<Proposal, { state: "out of date" }>,
): ProposalReading {
  const reading = {
    ...plain,
    badge: "Out of date",
    tone: "neutral" as const,
    struck: true,
  };
  switch (proposal.why) {
    case "changed":
      return {
        ...reading,
        tone: "warning",
        line: `It has changed since: it would now be “${proposal.changedTo}”. Nothing was requested. To request that, tell the Assistant.`,
        alert: true,
      };
    case "replaced":
      return {
        ...reading,
        line: "Replaced by a later message. Nothing was requested.",
      };
    case "never confirmed":
      return { ...reading, line: "Never confirmed. Nothing was requested." };
  }
}

export function ProposalCard({
  proposal,
  ended,
  onCancel,
  onConfirm,
}: {
  proposal: Proposal;
  ended: boolean;
  onCancel: () => void;
  onConfirm: (proposal: Confirmable) => void;
}) {
  const heading = useId();
  const reading = proposalReading(proposal);
  const { badge, tone, line, alert, struck, look, signIn, confirms } = reading;
  const waiting = confirms?.as === "Confirm";
  const tryAgain = confirms?.as === "Try again";
  const confirm = () => confirms && onConfirm(confirms.proposal);
  const group = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  // After each change: a focused button that has just gone leaves focus on
  // nothing, with no event to say so.
  useLayoutEffect(() => {
    const card = group.current;
    if (focused.current && card && !card.contains(document.activeElement)) {
      card.focus();
    }
  });
  return (
    <div
      ref={group}
      role="group"
      aria-labelledby={heading}
      // Focusable only by the card itself, never a stop for Tab.
      tabIndex={-1}
      onFocus={() => (focused.current = true)}
      onBlur={() => (focused.current = false)}
      className="mt-1 flex flex-col gap-2 rounded-lg border p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={heading} className="min-w-0 truncate font-medium">
          {proposalHeading(proposal)}
        </h3>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      <p className="wrap-break-word">
        {struck ? (
          <s className="text-muted-foreground">{proposal.summary}</s>
        ) : (
          proposal.summary
        )}
      </p>
      {line && (
        <p
          className={cn(
            "text-xs",
            !alert
              ? "text-muted-foreground"
              : tone === "warning"
                ? "text-warning-text"
                : "text-critical-text",
          )}
        >
          {line}
        </p>
      )}
      {(look || signIn || tryAgain) && (
        <div className="flex items-center justify-end gap-3 text-xs">
          {look && <ShellLink to={look.to}>{look.label}</ShellLink>}
          {signIn && (
            // A full page load, which the Shell answers with its sign-in.
            <a href={window.location.href} className={linkClassName}>
              Sign in
            </a>
          )}
          {tryAgain && (
            <Button
              size="xs"
              variant="outline"
              className="cursor-pointer"
              onClick={confirm}
            >
              <ArrowPathIcon className="size-4" /> Try again
            </Button>
          )}
        </div>
      )}
      {waiting && (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            className="cursor-pointer"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            className="cursor-pointer"
            disabled={!ended}
            onClick={confirm}
          >
            Confirm
          </Button>
        </div>
      )}
    </div>
  );
}
