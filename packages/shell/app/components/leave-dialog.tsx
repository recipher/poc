import type { LeaveWarningMessage } from "@poc/frame/message";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useRef, useState } from "react";
import { useBlocker } from "react-router";

/**
 * Stops each of the Shell's navigations while `warning` gives what the App
 * in its frame has to lose, and asks the User whether to leave. The same
 * Location included, since a click on the App already showing resets it.
 */
export function LeaveDialog({
  warning,
}: {
  warning: () => LeaveWarningMessage | undefined;
}) {
  // Kept as it was when asked: the App may finish while the dialog's open.
  const [lost, setLost] = useState<string>();
  const opener = useRef<HTMLElement>(null);
  const blocker = useBlocker(() => {
    const current = warning();
    if (!current) return false;
    setLost(current.message?.trim());
    opener.current = document.activeElement as HTMLElement | null;
    return true;
  });

  return (
    <ConfirmDialog
      open={blocker.state === "blocked"}
      onOpenChange={(open) => {
        if (!open && blocker.state === "blocked") blocker.reset();
      }}
      opener={opener}
      verb="Leave"
      record="this page"
      text={<p>{lost || "Changes you made may not be saved."}</p>}
      irreversible
      running={false}
      renderForm={(props) => (
        <form
          {...props}
          onSubmit={(event) => {
            event.preventDefault();
            blocker.proceed?.();
          }}
        />
      )}
    />
  );
}
