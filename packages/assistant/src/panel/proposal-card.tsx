import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { appLabel } from "@poc/chrome/apps";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { useId, useLayoutEffect, useRef } from "react";

import type { Proposal } from "../index.ts";
import { linkClassName, ShellLink } from "./shell-link.tsx";

/** A Proposal's heading: what would be done, and in which App. */
export const proposalHeading = ({ action, app }: Proposal) =>
  `${action} · ${appLabel(app)}`;

/** The card's badge, for where the Proposal stands. */
export function proposalBadge({ state, app }: Proposal): string {
  switch (state) {
    case "to confirm":
      return "To confirm";
    case "asking":
      return `Asking ${appLabel(app)}…`;
    case "done":
      return "Requested";
    case "not done":
      return "Not requested";
    case "unknown":
      return "Couldn’t tell";
    case "cancelled":
      return "Cancelled";
    case "out of date":
      return "Out of date";
  }
}

/**
 * What the card says under the summary, for where the Proposal stands:
 * none while its App is asked.
 */
export function proposalLine(proposal: Proposal): string | undefined {
  const { state, why, reason, changedTo } = proposal;
  const app = appLabel(proposal.app);
  switch (state) {
    case "to confirm":
      return "Nothing is requested until you confirm. To change it, tell the Assistant.";
    case "asking":
      return undefined;
    case "done":
      return "Requested.";
    case "cancelled":
      return "Nothing was requested.";
    case "unknown":
      return `Couldn’t tell whether it was requested: ${app} didn’t give a clear answer. Check in ${app} before you try again.`;
    case "not done":
      if (why === "refused") return `Not requested. ${reason ?? ""}`.trim();
      if (why === "unavailable") {
        return `Not requested: ${app} isn’t available just now.`;
      }
      return why === "signed out"
        ? "Not requested: you’re signed out."
        : `Not requested: ${app} can’t do this now.`;
    case "out of date":
      if (why === "changed") {
        return `It has changed since: it would now be “${changedTo}”. Nothing was requested. To request that, tell the Assistant.`;
      }
      return why === "replaced"
        ? "Replaced by a later message. Nothing was requested."
        : "Never confirmed. Nothing was requested.";
  }
}

/**
 * Whether Confirm came to nothing, or to nobody knowing: what the live
 * region says as an alert.
 */
export const cameToNothing = ({ state, why }: Proposal) =>
  state === "not done" ||
  state === "unknown" ||
  (state === "out of date" && why === "changed");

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
  onConfirm: () => void;
}) {
  const heading = useId();
  const { state, summary, why, link, retriable } = proposal;
  const waiting = state === "to confirm";
  const struck = state === "cancelled" || state === "out of date";
  const app = appLabel(proposal.app);
  const says = proposalLine(proposal);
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
        <Badge variant={waiting || state === "done" ? "default" : "outline"}>
          {proposalBadge(proposal)}
        </Badge>
      </div>
      <p className="wrap-break-word">
        {struck ? <s className="text-muted-foreground">{summary}</s> : summary}
      </p>
      {says && (
        <p
          className={
            cameToNothing(proposal)
              ? "text-xs text-destructive"
              : "text-xs text-muted-foreground"
          }
        >
          {says}
        </p>
      )}
      {(link || why === "signed out" || retriable) && (
        <div className="flex items-center justify-end gap-3 text-xs">
          {link && (
            <ShellLink to={link}>
              {state === "done" ? `See it in ${app}` : `Check in ${app}`}
            </ShellLink>
          )}
          {why === "signed out" && (
            // A full page load, which the Shell answers with its sign-in.
            <a href={window.location.href} className={linkClassName}>
              Sign in
            </a>
          )}
          {retriable && (
            <Button
              size="xs"
              variant="outline"
              className="cursor-pointer"
              onClick={onConfirm}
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
            onClick={onConfirm}
          >
            Confirm
          </Button>
        </div>
      )}
    </div>
  );
}
