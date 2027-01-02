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
import { focusIsNowhere } from "@poc/ui/lib/focus";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import {
  type MilestoneState,
  milestoneStateLabels,
  milestoneStates,
  needsReason,
} from "../lib/pay-runs";
import { MilestoneReasonDialog } from "./milestone-reason-dialog";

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
  const fetcher = useFetcher();
  const trigger = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<{
    state: MilestoneState;
    editing: boolean;
  } | null>(null);
  const saving = fetcher.state !== "idle";
  const wasSaving = useRef(false);
  useEffect(() => {
    // Its button, disabled while it saved, couldn't take focus from the menu.
    if (wasSaving.current && !saving && focusIsNowhere())
      trigger.current?.focus();
    wasSaving.current = saving;
  }, [saving]);

  const choose = (value: string) => {
    const state = value as MilestoneState;
    if (state === milestone.state) return;
    if (needsReason(state)) {
      setAsking({ state, editing: false });
      return;
    }
    void fetcher.submit(
      { milestoneId: milestone.id, name: milestone.name, state },
      { method: "post" },
    );
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            size="sm"
            disabled={disabled || saving}
            aria-label={`State of ${milestone.name}`}
            className="-ml-2"
          >
            {milestoneStateLabels[milestone.state]}
            <ChevronDownIcon aria-hidden className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-40">
          <DropdownMenuRadioGroup
            value={milestone.state}
            onValueChange={choose}
          >
            {milestoneStates.map((state) => (
              <DropdownMenuRadioItem key={state} value={state}>
                {milestoneStateLabels[state]}
                {needsReason(state) && "…"}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {needsReason(milestone.state) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  setAsking({ state: milestone.state, editing: true })
                }
              >
                Edit reason…
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {asking && (
        <MilestoneReasonDialog
          milestone={milestone}
          {...asking}
          opener={trigger}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}
