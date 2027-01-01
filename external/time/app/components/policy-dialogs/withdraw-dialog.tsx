import { submissionOf } from "@poc/ui/react-router";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import type { RefObject } from "react";

import { useDialogForm } from "../../lib/dialog-form";
import { inText } from "../../lib/place-names";
import type { Type } from "../../lib/policies";
import { HiddenFields } from "./dialog-parts";
import type { NamedPolicy } from "./dialog-values";

/**
 * Asks before withdrawing `type` in `policy`, over the dialog of its settings,
 * which goes with it once it's done. Draw it outside that dialog's form, which
 * would otherwise hear this one sent, and only while it's open.
 */
export function WithdrawDialog({
  type,
  policy,
  setHere,
  opener,
  onClose,
  onWithdrawn,
}: {
  type: Type;
  policy: NamedPolicy;
  /** Whether the Policy has settings of its own for it, which go too. */
  setHere: boolean;
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onWithdrawn: () => void;
}) {
  const { fetcher, errors } = useDialogForm(onWithdrawn);
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      opener={opener}
      verb="Withdraw"
      record={`${type.name} in ${inText(policy.name)}`}
      text={
        <p>
          Workers here can’t have it any more
          {setHere ? ", and its settings here go" : ""}. You can offer it again
          {setHere ? ", but you’d have to set it up again" : ""}.
        </p>
      }
      running={submissionOf(fetcher).running}
      error={errors.form}
      renderForm={({ children, ...props }) => (
        <fetcher.Form method="post" {...props}>
          <HiddenFields
            fields={{
              intent: "withdraw-type",
              typeId: type.id,
              name: type.name,
            }}
          />
          {children}
        </fetcher.Form>
      )}
    />
  );
}
