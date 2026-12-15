import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";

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
import {
  arrivalDraftOf,
  arrivalFactsOf,
  type TimeOffField,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { NewArrivalFields } from "./arrival-fields";
import { Field } from "./time-off-form";
import type { ArrivalEditing } from "../lib/arrival-opening";

/**
 * What an edit making `next` of `arrival` does, said before it's saved:
 * what each Type's Window becomes, which of its Standing Time off would
 * fall outside it, and, when the Worker puts the actual date in, that
 * only an Approver can change it afterwards.
 */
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
        <p
          key={line}
          className="font-medium text-amber-700 dark:text-amber-400"
        >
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

/**
 * An Arrival form's fetcher and its errors, from what the action
 * answered, calling `onDone` once each time it saves.
 */
function useArrivalFetcher(onDone: () => void) {
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result ? result : undefined;
  // Once for each save, however often the page renders after it.
  const handled = useRef<TimeOffFormResult>(undefined);
  useEffect(() => {
    if (saved && handled.current !== saved) {
      handled.current = saved;
      onDone();
    }
  }, [saved, onDone]);
  const errors: Partial<Record<TimeOffField, string>> =
    result && "errors" in result ? result.errors : {};
  return { fetcher, errors };
}

/**
 * "Edit Arrival": its kind, both dates and number of children, saying
 * what the edit does before it's saved. Posts `edit-arrival` to the
 * page's action, and `onDone` once saved.
 */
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
  const { fetcher, errors } = useArrivalFetcher(onDone);
  const [draft, setDraft] = useState(() => arrivalDraftOf(arrival));
  return (
    <fetcher.Form
      method="post"
      noValidate
      aria-label="Edit Arrival"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="edit-arrival" />
      <input type="hidden" name="id" value={arrival.id} />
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
      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={fetcher.state !== "idle"}>
          Save
        </Button>
      </div>
    </fetcher.Form>
  );
}

/**
 * The Arrival `?arrival=<id>` opens, in a dialog: "Edit Arrival" for
 * whoever may change it, its details otherwise, and its History.
 */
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
    <Dialog
      open={arrival !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{may ? "Edit Arrival" : "Arrival"}</DialogTitle>
          <DialogDescription>
            {arrival && arrivalText(arrival)}
          </DialogDescription>
        </DialogHeader>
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
              <li key={line.id}>{line.words}</li>
            ))}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Add date of birth" or "Add placement date", in a dialog: the date,
 * never in the future, and what it does before it's saved.
 */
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
  const { fetcher, errors } = useArrivalFetcher(close);
  const title =
    arrival.kind === "birth" ? "Add date of birth" : "Add placement date";
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        {title}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{arrivalText(arrival)}</DialogDescription>
          </DialogHeader>
          {open && (
            <fetcher.Form
              method="post"
              noValidate
              aria-label={title}
              className="flex flex-col gap-4"
            >
              <input type="hidden" name="intent" value="edit-arrival" />
              <input type="hidden" name="id" value={arrival.id} />
              <input type="hidden" name="kind" value={arrival.kind} />
              <input
                type="hidden"
                name="expectedDate"
                value={arrival.expectedDate}
              />
              <input type="hidden" name="children" value={arrival.children} />
              <Field
                id={`${id}-actual`}
                label={actualDateName(arrival.kind)}
                error={errors.actualDate}
              >
                <DatePicker
                  id={`${id}-actual`}
                  name="actualDate"
                  value={date}
                  max={editing.today}
                  onValueChange={setDate}
                  required
                />
              </Field>
              <ArrivalEditNotes
                arrival={arrival}
                next={
                  isIsoDate(date) ? { ...arrival, actualDate: date } : undefined
                }
                editing={editing}
              />
              {errors.form && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.form}
                </p>
              )}
              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={!isIsoDate(date) || fetcher.state !== "idle"}
                >
                  Save
                </Button>
              </div>
            </fetcher.Form>
          )}
        </DialogContent>
      </Dialog>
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
        {may ? "Edit Arrival" : "Arrival history"}
      </Button>
    </span>
  );
}
