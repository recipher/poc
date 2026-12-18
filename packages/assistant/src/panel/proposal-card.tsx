import { appLabel } from "@poc/chrome/apps";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { useId } from "react";

import type { Proposal } from "../index.ts";

/** A Proposal's heading: what would be done, and in which App. */
export const proposalHeading = ({ action, app }: Proposal) =>
  `${action} · ${appLabel(app)}`;

const badges: Record<Proposal["state"], string> = {
  "to confirm": "To confirm",
  cancelled: "Cancelled",
  "out of date": "Out of date",
};

/** What the card says under the summary, for where the Proposal stands. */
function standing({ state, why }: Proposal): string {
  if (state === "to confirm") {
    return "Nothing is requested until you confirm. To change it, tell the Assistant.";
  }
  if (state === "cancelled") return "Nothing was requested.";
  return why === "replaced"
    ? "Replaced by a later message. Nothing was requested."
    : "Never confirmed. Nothing was requested.";
}

/**
 * A Proposal's card, under the reply that made it: a group labelled by its
 * heading, the action and its App, with a status badge, the App's own
 * summary, and, while it's to confirm, Confirm and Cancel. It changes in
 * place and stays in the Conversation, and has no field to edit: to change
 * it, the User tells the Assistant. Cancelled or out of date, the summary
 * is struck through and the buttons go.
 *
 * Confirm is disabled until the reply has `ended`.
 */
export function ProposalCard({
  proposal,
  ended,
  onCancel,
}: {
  proposal: Proposal;
  /** Whether the reply that made it has ended. */
  ended: boolean;
  onCancel: () => void;
}) {
  const heading = useId();
  const { state, summary } = proposal;
  const waiting = state === "to confirm";
  return (
    <div
      role="group"
      aria-labelledby={heading}
      className="mt-1 flex flex-col gap-2 rounded-lg border p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={heading} className="min-w-0 truncate font-medium">
          {proposalHeading(proposal)}
        </h3>
        <Badge variant={waiting ? "default" : "outline"}>{badges[state]}</Badge>
      </div>
      <p className="wrap-break-word">
        {waiting ? summary : <s className="text-muted-foreground">{summary}</s>}
      </p>
      <p className="text-xs text-muted-foreground">{standing(proposal)}</p>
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
          <Button size="sm" className="cursor-pointer" disabled={!ended}>
            Confirm
          </Button>
        </div>
      )}
    </div>
  );
}
