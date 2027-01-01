import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { useId, useState } from "react";

import {
  type ArrivalFacts,
  type ArrivalShown,
  actualDateName,
  arrivalText,
  mayEditArrival,
  outsideArrivalWindowNotes,
  windowsText,
} from "../lib/arrivals";
import { isIsoDate } from "../lib/days";
import type { HistoryLine } from "../lib/time-off-history";
import { arrivalDraftOf, arrivalFactsOf } from "../lib/time-off-forms";
import { toastFields } from "../lib/time-off-toasts";
import { useSavingFetcher } from "../lib/use-saving-fetcher";
import { NewArrivalFields } from "./arrival-fields";
import {
  Buttons,
  FormDialog,
  FormError,
  HiddenFields,
} from "./policy-dialogs/dialog-parts";
import type { ArrivalEditing } from "../lib/arrival-opening";
import { Said } from "./said";

export function ArrivalEditNotes({
  arrival,
  next,
  editing,
}: {
  arrival: ArrivalShown;
  next: ArrivalFacts | undefined;
  editing: ArrivalEditing;
}) {
  if (!next) return null;
  const would = { ...arrival, ...next };
  const name = (id: string) => editing.typeNames[id] ?? "Time off";
  const outside = outsideArrivalWindowNotes(would, name, editing.calendar);
  return (
    <section aria-label="What it does" className="flex flex-col gap-1 text-sm">
      {windowsText(would, name).map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
      {outside.map((line) => (
        <p key={line} className="font-medium text-warning-text">
          {line}
        </p>
      ))}
      {editing.role === "worker" &&
        arrival.actualDate === null &&
        next.actualDate !== null && (
          <p className="text-xs text-muted-foreground">
            Once it’s saved, only an Approver can change it.
          </p>
        )}
    </section>
  );
}

function EditArrivalForm({
  arrival,
  editing,
  onDone,
}: {
  arrival: ArrivalShown;
  editing: ArrivalEditing;
  onDone: () => void;
}) {
  const id = useId();
  const { fetcher, form, errors, saving } = useSavingFetcher(onDone);
  const [draft, setDraft] = useState(() => arrivalDraftOf(arrival));
  return (
    <fetcher.Form
      ref={form}
      method="post"
      noValidate
      aria-label="Edit Arrival"
      className="flex flex-col gap-4"
    >
      <HiddenFields
        fields={{
          intent: "edit-arrival",
          id: arrival.id,
          ...toastFields("save", "the Arrival"),
        }}
      />
      <NewArrivalFields
        id={id}
        value={draft}
        onChange={setDraft}
        errors={errors}
        actualMax={editing.today}
      />
      <ArrivalEditNotes
        arrival={arrival}
        next={arrivalFactsOf(draft)}
        editing={editing}
      />
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={onDone} />
    </fetcher.Form>
  );
}

export function ArrivalDialog({
  arrival,
  history,
  editing,
  onClose,
}: {
  arrival: ArrivalShown | undefined;
  history: readonly HistoryLine[];
  editing: ArrivalEditing;
  onClose: () => void;
}) {
  const may =
    arrival !== undefined &&
    mayEditArrival(arrival, editing.role, editing.archived);
  return (
    <FormDialog
      open={arrival !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={may ? "Edit Arrival" : "Arrival"}
      description={arrival && arrivalText(arrival)}
    >
      {arrival && may && (
        <EditArrivalForm
          key={arrival.id}
          arrival={arrival}
          editing={editing}
          onDone={onClose}
        />
      )}
      {arrival && !may && (
        <p className="text-sm text-muted-foreground">
          {editing.archived
            ? "They’re Archived, so nobody can change it."
            : "Its date is in, so only an Approver can change it."}
        </p>
      )}
      <section aria-label="History" className="flex flex-col gap-1 text-sm">
        <h3 className="font-medium">History</h3>
        <ul className="flex flex-col gap-1 text-muted-foreground">
          {history.map((line) => (
            <li key={line.id}>
              <Said words={line.words} />
            </li>
          ))}
        </ul>
      </section>
    </FormDialog>
  );
}

function ActualDateDialog({
  arrival,
  editing,
}: {
  arrival: ArrivalShown;
  editing: ArrivalEditing;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const close = () => setOpen(false);
  const { fetcher, form, errors, saving } = useSavingFetcher(close);
  const title =
    arrival.kind === "birth" ? "Add date of birth" : "Add placement date";
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        {title}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={arrivalText(arrival)}
      >
        {open && (
          <fetcher.Form
            ref={form}
            method="post"
            noValidate
            aria-label={title}
            className="flex flex-col gap-4"
          >
            <HiddenFields
              fields={{
                intent: "edit-arrival",
                id: arrival.id,
                kind: arrival.kind,
                expectedDate: arrival.expectedDate,
                children: String(arrival.children),
                ...toastFields("save", "the Arrival"),
              }}
            />
            <FormField
              name="actualDate"
              id={`${id}-actual`}
              label={actualDateName(arrival.kind)}
              {...(errors.actualDate && { error: errors.actualDate })}
            >
              {(control) => (
                <DatePicker
                  {...control}
                  name="actualDate"
                  value={date}
                  max={editing.today}
                  onValueChange={setDate}
                  required
                />
              )}
            </FormField>
            <ArrivalEditNotes
              arrival={arrival}
              next={
                isIsoDate(date) ? { ...arrival, actualDate: date } : undefined
              }
              editing={editing}
            />
            <FormError>{errors.form}</FormError>
            <Buttons
              saving={saving}
              waiting={!isIsoDate(date)}
              onCancel={close}
            />
          </fetcher.Form>
        )}
      </FormDialog>
    </>
  );
}

/**
 * What may be done from an Arrival's card: on its first, put its actual
 * date in while it has none; on any, open it, to edit it where the User
 * may (`onOpen`), or to see its History.
 */
export function ArrivalCardActions({
  arrival,
  first,
  editing,
  onOpen,
}: {
  arrival: ArrivalShown | undefined;
  first: boolean;
  editing: ArrivalEditing;
  onOpen: (id: string) => void;
}) {
  if (!arrival) return null;
  const may = mayEditArrival(arrival, editing.role, editing.archived);
  return (
    <span className="flex flex-wrap items-center gap-2">
      {first && may && arrival.actualDate === null && (
        <ActualDateDialog arrival={arrival} editing={editing} />
      )}
      <Button size="sm" variant="ghost" onClick={() => onOpen(arrival.id)}>
        {may ? "Edit Arrival" : "Arrival History"}
      </Button>
    </span>
  );
}
