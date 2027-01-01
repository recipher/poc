import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";

import { fileRequestRefusals } from "../lib/file-requests";
import { useSave } from "../lib/use-save";

const ways = {
  completed: { button: "Complete", verb: "Complete", variant: "default" },
  cancelled: { button: "Cancel request", verb: "Cancel", variant: "ghost" },
} as const;

export function CloseFileRequest({ as }: { as: keyof typeof ways }) {
  const save = useSave(fileRequestRefusals);
  const { button, verb, variant } = ways[as];
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant={variant}>
          {button}
        </Button>
      }
      verb={verb}
      record="this File request"
      text="They can’t answer it after this, and it can’t be opened again. What they’ve sent stays."
      irreversible
      dismiss="Keep it open"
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
