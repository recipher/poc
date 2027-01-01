import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import type { ReactNode } from "react";

import {
  eraseFileRequestTitlePath,
  eraseRefusals,
  eraseTransferPath,
  maxEraseReasonLength,
} from "../lib/erasing";
import { useSave } from "../lib/use-save";
import { DownloadTimeline } from "./download-timeline";
import { SaveForm } from "./save-form";

export function EraseTransfer({
  id,
  answers,
  misdelivery,
}: {
  id: string;
  answers: boolean;
  misdelivery: boolean;
}) {
  return (
    <Erase
      button="Erase"
      record="this Transfer"
      to={eraseTransferPath(id)}
      text={
        <>
          <p>
            Its files, message, title and file names go for good, from its
            History too. Both sides will see that it was Erased. Who sent and
            downloaded what kinds of file, and when, stays. A copy already
            downloaded can’t be taken back.
          </p>
          {misdelivery ? (
            <>
              <p>
                <strong>This is a Misdelivery.</strong> A report of the breach
                may need its title, file names and what anyone wrote, so
                download its timeline first.
              </p>
              <div>
                <DownloadTimeline id={id} />
              </div>
            </>
          ) : (
            <p>
              <strong>Did it go to the wrong person?</strong> A report of the
              breach may need its title and file names. Have it recalled or
              marked as a Misdelivery first, which stops Downloads straight
              away, then download its timeline.
            </p>
          )}
          {answers && (
            <p>
              It answers a File request, whose title stays. Erase that from the
              request’s own page once it’s closed.
            </p>
          )}
          <p>You can’t undo this.</p>
        </>
      }
    />
  );
}

export function EraseFileRequestTitle({ id }: { id: string }) {
  return (
    <Erase
      button="Erase title"
      record="this File request’s title"
      to={eraseFileRequestTitlePath(id)}
      text={
        <>
          <p>
            Its title, and any it had before, go for good, from its History too.
            Everything else about it stays.
          </p>
          <p>
            What was sent in answer keeps its own title and files. Erase each of
            those from its own page.
          </p>
          <p>You can’t undo this.</p>
        </>
      }
    />
  );
}

function Erase({
  button,
  record,
  to,
  text,
}: {
  button: string;
  record: string;
  to: string;
  text: ReactNode;
}) {
  const save = useSave(eraseRefusals, to);
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="outline">
          {button}
        </Button>
      }
      verb="Erase"
      record={record}
      text={text}
      irreversible
      running={save.running}
      error={save.error}
      renderForm={({ children, ...props }) => (
        <SaveForm
          {...props}
          save={save}
          label={`Erase ${record}`}
          fields={["reason"]}
          check={({ reason }) =>
            reason?.trim() ? {} : { reason: "Enter a reason" }
          }
          onSave={({ reason }) => save.post({ reason })}
        >
          {({ field }) => (
            <>
              <FormField
                {...field("reason")}
                label="Reason"
                hint="Only our staff see it, for as long as the record is kept. Leave out personal details, such as someone’s name."
              >
                {(control) => (
                  <Textarea
                    {...control}
                    name="reason"
                    required
                    maxLength={maxEraseReasonLength}
                  />
                )}
              </FormField>
              {children}
            </>
          )}
        </SaveForm>
      )}
    />
  );
}
