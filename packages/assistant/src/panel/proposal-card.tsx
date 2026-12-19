import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { appLabel } from "@poc/chrome/apps";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { useId, useLayoutEffect, useRef } from "react";

import type { Confirmable, Proposal } from "../index.ts";
import { linkClassName, ShellLink } from "./shell-link.tsx";

/** A Proposal's heading: what would be done, and in which App. */
export const proposalHeading = ({ action, app }: Proposal) =>
  `${action} · ${appLabel(app)}`;

/** What a Proposal's card shows for where it stands. */
export interface ProposalReading {
  /** Its status badge. */
  badge: string;
  /** Whether the badge stands out: while it waits, and once done. */
  marked: boolean;
  /** What it says under the summary: nothing while its App is asked. */
  line?: string;
  /**
   * Whether Confirm came to nothing, or to nobody knowing: said as an
   * alert, in the destructive colour.
   */
  alert: boolean;
  /** Whether the summary is struck through: cancelled, or out of date. */
  struck: boolean;
  /** Its link: to see it in its App, or to look for it there. */
  look?: { to: string; label: string };
  /** Whether it offers sign-in: where it wasn't done for signing out. */
  signIn: boolean;
  /**
   * What Confirm would act on, where it can be pressed: as Confirm, beside
   * Cancel, while it waits, or as Try again.
   */
  confirms?: { proposal: Confirmable; as: "Confirm" | "Try again" };
}

/** What every reading starts from: a card with nothing to add. */
const plain = { marked: false, alert: false, struck: false, signIn: false };

/**
 * What `proposal`'s card shows, for where it stands: the one place that
 * reads its state.
 */
export function proposalReading(proposal: Proposal): ProposalReading {
  const app = appLabel(proposal.app);
  switch (proposal.state) {
    case "to confirm":
      return {
        ...plain,
        badge: "To confirm",
        marked: true,
        line: "Nothing is requested until you confirm. To change it, tell the Assistant.",
        confirms: { proposal, as: "Confirm" },
      };
    case "asking":
      return { ...plain, badge: `Asking ${app}…` };
    case "done":
      return {
        ...plain,
        badge: "Requested",
        marked: true,
        line: "Requested.",
        look: { to: proposal.link, label: `See it in ${app}` },
      };
    case "cancelled":
      return {
        ...plain,
        badge: "Cancelled",
        line: "Nothing was requested.",
        struck: true,
      };
    case "unknown":
      return {
        ...plain,
        badge: "Couldn’t tell",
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

/** A `not done` Proposal's reading, by why. */
function notDone(
  proposal: Extract<Proposal, { state: "not done" }>,
  app: string,
): ProposalReading {
  const reading = { ...plain, badge: "Not requested", alert: true };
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

/** An `out of date` Proposal's reading, by why. */
function outOfDate(
  proposal: Extract<Proposal, { state: "out of date" }>,
): ProposalReading {
  const reading = { ...plain, badge: "Out of date", struck: true };
  switch (proposal.why) {
    case "changed":
      return {
        ...reading,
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

/**
 * A Proposal's card, under the reply that made it: a group labelled by its
 * heading, the action and its App, with a status badge, the App's own
 * summary, and, while it's to confirm, Confirm and Cancel. It changes in
 * place and stays in the Conversation, and has no field to edit: to change
 * it, the User tells the Assistant. Cancelled or out of date, the summary
 * is struck through and the buttons go.
 *
 * Confirm is disabled until the reply has `ended`. Once confirmed, the
 * card reads what became of it: done, with a link to see it in its App;
 * not done, with why, and a link to sign in where that's why; or that
 * nobody could tell, with a link to look in its App. Try again, which is
 * Confirm again, shows while the Proposal is `retriable`.
 *
 * A button that is pressed goes as the card changes. The keyboard's focus
 * then rests on the card itself, and isn't dropped to the page: it moves
 * nowhere else, and never when it wasn't in the card.
 */
export function ProposalCard({
  proposal,
  ended,
  onCancel,
  onConfirm,
}: {
  proposal: Proposal;
  /** Whether the reply that made it has ended. */
  ended: boolean;
  onCancel: () => void;
  /** Confirm, or Try again, on the card's Proposal. */
  onConfirm: (proposal: Confirmable) => void;
}) {
  const heading = useId();
  const reading = proposalReading(proposal);
  const { badge, line, alert, struck, look, signIn, confirms } = reading;
  const waiting = confirms?.as === "Confirm";
  const tryAgain = confirms?.as === "Try again";
  const confirm = () => confirms && onConfirm(confirms.proposal);
  const group = useRef<HTMLDivElement>(null);
  /** Whether focus is in the card, as its focus events last said. */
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
        <Badge variant={reading.marked ? "default" : "outline"}>{badge}</Badge>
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
          className={
            alert ? "text-xs text-destructive" : "text-xs text-muted-foreground"
          }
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
