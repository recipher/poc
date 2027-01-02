import { Button } from "@poc/ui/components/button";
import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { WorkerMay } from "../lib/own-time-off";
import { timeOffName } from "../lib/time-off-toasts";
import { toastFields } from "../lib/worker-toasts";
import { useSavingFetcher } from "../lib/use-saving-fetcher";
import { ReasonField } from "./field";
import { FormError, HiddenFields } from "./form-parts";

interface Cancelled {
  id: string;
  typeName: string;
}

/**
 * Cancels the User's own Time off: a request nobody has decided goes at once, and
 * anything else asks first, in place.
 */
export function CancelButton({
  how,
  ...timeOff
}: Cancelled & { how: NonNullable<WorkerMay["cancel"]> }) {
  const { fetcher, form, errors, saving } = useSavingFetcher();
  if (how === "cancel") {
    return <AskFirst {...timeOff} />;
  }
  return (
    <fetcher.Form ref={form} method="post" className="contents">
      <HiddenFields
        fields={{
          intent: "cancel-time-off",
          id: timeOff.id,
          ...toastFields("withdraw", timeOff.typeName),
        }}
      />
      <Button size="sm" variant="destructive" type="submit" disabled={saving}>
        Withdraw
      </Button>
      <FormError>{errors.form}</FormError>
    </fetcher.Form>
  );
}

/** Cancels a Worker's Time off, as an Approver, asking first, with a reason they read. */
export const CancelWithReason = ({
  workerName,
  ...timeOff
}: Cancelled & { workerName: string }) => (
  <AskFirst {...timeOff} workerName={workerName}>
    <ReasonField
      label={`Why, for ${workerName} to read`}
      hint="Optional. It shows in the History."
      autoFocus
    />
  </AskFirst>
);

/** The button, and in its place once it's pressed, the question it asks. */
function AskFirst({
  id,
  typeName,
  workerName,
  children,
}: Cancelled & {
  workerName?: string;
  children?: ReactNode;
}) {
  const titleId = useId();
  const { fetcher, form, errors, saving } = useSavingFetcher();
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  // What had focus goes as the question comes, and as it goes.
  useLayoutEffect(() => {
    if (asked.current === asking) return;
    asked.current = asking;
    if (!asking) opener.current?.focus();
    else if (!question.current?.contains(document.activeElement)) {
      question.current?.focus();
    }
  }, [asking]);
  const name = timeOffName(typeName, workerName);
  if (!asking) {
    return (
      <Button
        ref={opener}
        size="sm"
        variant="destructive"
        onClick={() => setAsking(true)}
      >
        Cancel Time off
      </Button>
    );
  }
  return (
    <fetcher.Form ref={form} method="post" className="w-full">
      <HiddenFields
        fields={{
          intent: "cancel-time-off",
          id,
          ...toastFields("cancel", name),
        }}
      />
      <div
        ref={question}
        role="group"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-text`}
        tabIndex={-1}
        className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3 outline-none"
      >
        <div className="flex flex-col gap-1">
          <h3 id={titleId} className="font-medium">
            Cancel {name}?
          </h3>
          <p id={`${titleId}-text`} className="text-muted-foreground">
            You can’t undo this, but you can enter the days again.
          </p>
        </div>
        {children}
        <FormError>{errors.form}</FormError>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="destructive"
            type="submit"
            disabled={saving}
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
      </div>
    </fetcher.Form>
  );
}
