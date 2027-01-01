import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";

import {
  recallNoteReaders,
  recallPath,
  recallReasons,
  recallRefusals,
} from "../lib/recalling";
import type { TransferSide } from "../lib/transfers";
import { useSave } from "../lib/use-save";
import { NoteField } from "./note-field";
import { Reasons } from "./reasons";
import { SaveForm } from "./save-form";

export function RecallTransfer({
  id,
  side,
  to,
}: {
  id: string;
  side: TransferSide;
  to: string;
}) {
  const save = useSave(recallRefusals, recallPath(id));
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="outline">
          Recall
        </Button>
      }
      verb="Recall"
      record="this Transfer"
      text={
        <p>
          We delete its files and message at once. If {to} could already see it,
          they’ll see that it was Recalled, but not its title, file names or
          your reason. A copy already downloaded can’t be taken back. You can’t
          undo this.
        </p>
      }
      irreversible
      running={save.running}
      error={save.error}
      renderForm={({ children, ...props }) => (
        <SaveForm
          {...props}
          save={save}
          label="Recall this Transfer"
          fields={["reason", "note"]}
          check={({ reason }) => (reason ? {} : { reason: "Choose a reason" })}
          onSave={({ reason, note }) => save.post({ side, reason, note })}
        >
          {({ field }) => (
            <>
              <Reasons
                field={field("reason")}
                label="Why?"
                labels={recallReasons}
              />
              <NoteField field={field("note")} hint={recallNoteReaders[side]} />
              {children}
            </>
          )}
        </SaveForm>
      )}
    />
  );
}
