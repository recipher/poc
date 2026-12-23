import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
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
 * the page stays put, and shows the state it's moving to meanwhile.
 */
export function MilestoneStateMenu({
  milestone,
}: {
  milestone: { id: string; name: string; state: MilestoneState };
}) {
  const fetcher = useFetcher<{ refused?: string } | null>();
  // The dialog checks the reason as the action does, so it closes as it submits.
  const [asking, setAsking] = useState<MilestoneState | null>(null);
  const moving = fetcher.formData?.get("state") as MilestoneState | undefined;
  const shown = moving ?? milestone.state;

  const choose = (value: string) => {
    const state = value as MilestoneState;
    if (state === milestone.state) return;
    if (needsReason(state)) {
      setAsking(state);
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
        </DropdownMenuContent>
      </DropdownMenu>
      <MilestoneReasonDialog
        // A fresh reason each time it opens.
        key={asking ?? "closed"}
        milestoneId={milestone.id}
        name={milestone.name}
        state={asking}
        fetcher={fetcher}
        onClose={() => setAsking(null)}
      />
    </>
  );
}
