import { Label } from "@poc/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useSubmission } from "@poc/ui/react-router";
import { useState } from "react";
import { type To, useLocation } from "react-router";

import { useGenerateFormNavigate } from "../lib/generate-form-navigation";
import { all, type BulkForm } from "../lib/schedules/bulk-generation-form";
import { BulkGenerationRunning } from "./bulk-generation-running";
import { GenerateActions } from "./generate-actions";

const countOf = (count: number, noun: string) =>
  `${count} ${count === 1 ? noun : `${noun}s`}`;

/** The rest of the form for a choice that starts a Bulk generation. */
export function BulkGenerationFields({
  bulk: { legalEntityId, payGroupId, name, months, range, size },
  refusal,
  runningId,
  cancel,
}: {
  bulk: BulkForm;
  refusal?: string;
  /** The User's Bulk generation that kept this from starting. */
  runningId?: string;
  cancel: To;
}) {
  const location = useLocation();
  const navigateForm = useGenerateFormNavigate();
  const { running: starting } = useSubmission({});
  const [{ from, to }, setMonths] = useState(range);
  // The size is of the months last loaded, so not yet of ones just chosen.
  const counted = from === range.from && to === range.to;

  function chooseMonths(next: { from: string; to: string }) {
    setMonths(next);
    const params = new URLSearchParams(location.search);
    params.set("from", next.from);
    params.set("to", next.to);
    navigateForm(params);
  }

  return (
    <>
      <input type="hidden" name="intent" value="generate-all" />
      <input type="hidden" name="generatingFor" value={name} />
      {payGroupId === all && (
        <>
          <input type="hidden" name="legalEntity" value={legalEntityId} />
          <input type="hidden" name="payGroup" value={all} />
        </>
      )}
      <div className="grid grid-cols-2 gap-4">
        {(
          [
            ["from", "From month", from],
            ["to", "To month", to],
          ] as const
        ).map(([field, label, value]) => (
          <div key={field} className="flex flex-col gap-2">
            <Label htmlFor={`generate-${field}`}>{label}</Label>
            <Select
              name={field}
              value={value}
              onValueChange={(next) =>
                chooseMonths({ from, to, [field]: next })
              }
            >
              <SelectTrigger id={`generate-${field}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map(({ first, label }) => (
                  <SelectItem key={first} value={first}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {counted
          ? `${countOf(size.cycles, "Cycle")} in ${countOf(size.payGroups, "Pay group")}, generated in the background.`
          : "Counting Cycles…"}
      </p>
      {refusal && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {refusal}
        </p>
      )}
      {runningId && (
        <BulkGenerationRunning bulkGenerationId={runningId}>
          You have a Bulk generation running, and can start another once it
          ends.
        </BulkGenerationRunning>
      )}
      <GenerateActions
        disabled={starting || !counted || size.cycles === 0}
        cancel={cancel}
      />
    </>
  );
}
