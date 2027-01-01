import { ArrowUturnLeftIcon } from "@heroicons/react/16/solid";
import { useComposedRefs } from "radix-ui/internal";
import * as React from "react";

import { Button } from "../components/button";
import { aroundControl, focusNearest } from "../lib/focus";

/**
 * Restores an Archived record at once, without asking, as it's quick to undo. Put it
 * in the App's own form, which it submits with an `intent` of `restore`, and say how
 * it went in a toast. In a React Router App `useSubmission` has `saving`, as
 * `running`.
 *
 * While it saves, focus goes to what's around it with `tabIndex={-1}`, as a
 * `ListAndDetail` and a `ProfileSplit` have, and comes back if it fails. Where
 * restoring would lose edits, make it the `trigger` of a `ConfirmDialog`, with
 * `type="button"`.
 */
function RestoreButton({
  saving = false,
  ref,
  ...props
}: Omit<
  React.ComponentProps<typeof Button>,
  "children" | "disabled" | "variant" | "size"
> & {
  /** From when it's sent until the page shows it, or why not. */
  saving?: boolean;
}) {
  const button = React.useRef<HTMLButtonElement>(null);
  const movedTo = React.useRef<Element>(undefined);
  const wasSaving = React.useRef(saving);
  React.useEffect(() => {
    if (wasSaving.current === saving) return;
    wasSaving.current = saving;
    if (saving) {
      movedTo.current = focusNearest(aroundControl(button.current));
    } else if (
      document.activeElement === movedTo.current &&
      document.hasFocus()
    ) {
      button.current?.focus();
    }
  }, [saving]);
  return (
    <Button
      ref={useComposedRefs(ref, button)}
      type="submit"
      name="intent"
      value="restore"
      variant="outline"
      size="sm"
      disabled={saving}
      {...props}
    >
      <ArrowUturnLeftIcon aria-hidden className="size-4" />
      Restore
    </Button>
  );
}

export { RestoreButton };
