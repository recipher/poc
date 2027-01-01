import type { AppFormProps } from "@poc/ui/lib/app-form";
import { useState } from "react";

import { couldnt } from "./couldnt";

/**
 * What a `ConfirmDialog` needs to run `act` and say how it went: `doing` is what
 * couldn't be done. Kept here, as a mutation that's answered at once never shows
 * that it was pending.
 */
export function useConfirmed(doing: string, act: () => Promise<unknown>) {
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);

  function run(event: React.FormEvent) {
    event.preventDefault();
    setRunning(true);
    act().then(
      () => {
        setFailed(false);
        setRunning(false);
      },
      () => {
        setFailed(true);
        setRunning(false);
      },
    );
  }

  return {
    running,
    error: failed && couldnt(doing),
    renderForm: (props: AppFormProps) => <form {...props} onSubmit={run} />,
  };
}
