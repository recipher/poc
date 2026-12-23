import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import { useState } from "react";
import { useFetcher } from "react-router";

import {
  type MilestoneState,
  milestoneStateLabels,
  milestoneStates,
  needsReason,
} from "../lib/pay-runs";
import { MilestoneReasonDialog } from "./milestone-reason-dialog";

/**
 * A Milestone's state, as an Administrator's inline menu, "State of
 * <name>", of every Milestone state, the current one checked. Pending, In
 * progress and Completed save at once; Blocked and Skipped first ask for a
 * reason in `MilestoneReasonDialog`. Each posts `milestoneId`, `state` and
 * any `reason` to the Milestones tab's action, through its own fetcher, so
 * the page stays put, and shows the state it's moving to meanwhile. A
 * Blocked or Skipped Milestone's menu also offers “Edit reason…”, which
 * reopens the dialog with the reason it holds, the state unchanged.
 * `disabled` while the Pay run's Off-cycle is Archived.
 */
export function MilestoneStateMenu({
  milestone,
  disabled = false,
}: {
  milestone: {
    id: string;
    name: string;
    state: MilestoneState;
    reason: string | null;
  };
  disabled?: boolean;
}) {
  const fetcher = useFetcher<{ refused?: string } | null>();
  // The dialog checks the reason as the action does, so it closes as it submits.
  const [asking, setAsking] = useState<{
    state: MilestoneState;
    editing: boolean;
  } | null>(null);
  const moving = fetcher.formData?.get("state") as MilestoneState | undefined;
  const shown = moving ?? milestone.state;

  const choose = (value: string) => {
    const state = value as MilestoneState;
    if (state === milestone.state) return;
    if (needsReason(state)) {
      setAsking({ state, editing: false });
      return;
    }
    void fetcher.submit(
      { milestoneId: milestone.id, state },
      { method: "post" },
    );
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            aria-label={`State of ${milestone.name}`}
            className="-ml-2"
          >
            {milestoneStateLabels[shown]}
            <ChevronDownIcon aria-hidden className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-40">
          <DropdownMenuRadioGroup value={shown} onValueChange={choose}>
            {milestoneStates.map((state) => (
              <DropdownMenuRadioItem key={state} value={state}>
                {milestoneStateLabels[state]}
                {needsReason(state) && "…"}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {needsReason(shown) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => setAsking({ state: shown, editing: true })}
              >
                Edit reason…
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <MilestoneReasonDialog
        // A fresh reason each time it opens.
        key={asking ? `${asking.state}-${asking.editing}` : "closed"}
        milestoneId={milestone.id}
        name={milestone.name}
        state={asking?.state ?? null}
        reason={asking?.editing ? (milestone.reason ?? "") : undefined}
        fetcher={fetcher}
        onClose={() => setAsking(null)}
      />
    </>
  );
}
