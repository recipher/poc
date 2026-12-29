import { Button } from "@poc/ui/components/button";
import { Textarea } from "@poc/ui/components/textarea";
import { useId, useState } from "react";
import { useFetcher } from "react-router";

import type { WorkerMay } from "../lib/own-time-off";
import {
  mostReasonCharacters,
  type TimeOffFormResult,
} from "../lib/time-off-forms";

/** Withdraws a request, or cancels what stands, in one click. */
export function CancelButton({
  id,
  how,
}: {
  id: string;
  how: NonNullable<WorkerMay["cancel"]>;
}) {
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const error = result && "errors" in result ? result.errors.form : undefined;
  return (
    <fetcher.Form method="post" className="contents">
      <input type="hidden" name="intent" value="cancel-time-off" />
      <input type="hidden" name="id" value={id} />
      <Button
        size="sm"
        variant="destructive"
        type="submit"
        disabled={fetcher.state !== "idle"}
      >
        {how === "withdraw" ? "Withdraw" : "Cancel time off"}
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
    </fetcher.Form>
  );
}

/**
 * An Approver's cancelling, with an optional reason for the Worker, kept
 * in the History: one click to ask why, one to cancel.
 */
export function CancelWithReason({
  id,
  workerName,
}: {
  id: string;
  workerName: string;
}) {
  const fieldId = useId();
  const fetcher = useFetcher<TimeOffFormResult>();
  const [asking, setAsking] = useState(false);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const error = result && "errors" in result ? result.errors.form : undefined;
  if (!asking) {
    return (
      <Button size="sm" variant="destructive" onClick={() => setAsking(true)}>
        Cancel time off
      </Button>
    );
  }
  return (
    <fetcher.Form
      method="post"
      className="flex w-full flex-col gap-2 rounded-md border bg-muted/40 p-3"
    >
      <input type="hidden" name="intent" value="cancel-time-off" />
      <input type="hidden" name="id" value={id} />
      <label htmlFor={fieldId} className="text-sm font-medium">
        Why, for {workerName} to read
      </label>
      <p className="text-xs text-muted-foreground">
        Optional. It shows in the History.
      </p>
      <Textarea
        id={fieldId}
        name="reason"
        rows={2}
        maxLength={mostReasonCharacters}
        autoFocus
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="destructive"
          type="submit"
          disabled={fetcher.state !== "idle"}
        >
          Cancel it
        </Button>
        <Button
          size="sm"
          type="button"
          variant="ghost"
          onClick={() => setAsking(false)}
        >
          Never mind
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fetcher.Form>
  );
}
