import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";

import { fileRequestRefusals } from "../lib/file-requests";
import { useSave } from "../lib/use-save";

const ways = {
  completed: {
    button: "Complete",
    verb: "Complete",
    variant: "default",
    dismiss: undefined,
  },
  cancelled: {
    button: "Cancel request",
    verb: "Cancel",
    variant: "ghost",
    dismiss: "Keep it open",
  },
} as const;

export function CloseFileRequest({ as }: { as: keyof typeof ways }) {
  const save = useSave(fileRequestRefusals);
  const { button, verb, variant, dismiss } = ways[as];
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant={variant}>
          {button}
        </Button>
      }
      verb={verb}
      record="this File request"
      text="They can’t answer it after this. What they’ve sent stays. You can’t undo this."
      irreversible
      dismiss={dismiss}
      running={save.running}
      error={save.error}
      renderForm={(props) => (
        <form
          {...props}
          onSubmit={(event) => {
            event.preventDefault();
            save.post({ closeAs: as });
          }}
        />
      )}
    />
  );
}
