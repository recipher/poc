import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useId, useState } from "react";

import { isIsoDate } from "../lib/days";
import { occasionEditedOf, whatForOf } from "../lib/occasion-figures";
import { mayChange, type OccasionEditing } from "../lib/occasion-opening";
import {
  caseKeptText,
  casesToChangeTo,
  type OccasionShown,
  whatForHeading,
  whatForText,
} from "../lib/occasions";
import type { HistoryLine } from "../lib/time-off-history";
import { useSavingFetcher } from "../lib/use-saving-fetcher";
import { CaseField } from "./occasion-choice";
import { Field } from "./time-off-form";

/**
 * What saving a change does, before it's saved: the amount and Deadline
 * `occasion` would have, and, in amber, which of its Time off would be over
 * or late, which stays all the same.
 */
function WhatItDoes({
  occasion,
  next,
  editing,
}: {
  occasion: OccasionShown;
  next: Parameters<typeof occasionEditedOf>[1];
  editing: OccasionEditing;
}) {
  const { gives, warnings } = occasionEditedOf(occasion, next, editing.worker);
  return (
    <section aria-label="What it does" className="flex flex-col gap-1 text-sm">
      {gives.map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
      {warnings.map((line) => (
        <p
          key={line}
          className="font-medium text-amber-700 dark:text-amber-400"
        >
          {line}
        </p>
      ))}
      {occasion.standing.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Time off already here for it stays as it is.
        </p>
      )}
    </section>
  );
}

/**
 * Changes an Occasion's Case, to another its Type's Policy lists today, or
 * says why it can't be, and its date, saying what that does before it's
 * saved. Posts `edit-occasion` to the page's action, and `onDone` once saved.
 */
function ChangeForm({
  occasion,
  editing,
  onDone,
}: {
  occasion: OccasionShown;
  editing: OccasionEditing;
  onDone: () => void;
}) {
  const id = useId();
  const { fetcher, errors } = useSavingFetcher(onDone);
  const { setting, typeId } = occasion;
  const { caseName } = setting;
  const fresh = editing.offered.find((type) => type.id === typeId)?.occasion;
  const to = casesToChangeTo(setting, fresh);
  const others = "others" in to ? to.others : [];
  const [date, setDate] = useState(occasion.date);
  // "" for the Case it has, where that isn't listed any more, or none.
  const names = (fresh ?? []).flatMap((one) =>
    one.caseName === undefined
      ? []
      : others.includes(one)
        ? [one.caseName]
        : [caseName!],
  );
  const [chosen, setChosen] = useState(caseName ?? "");
  const picked = names.includes(chosen) ? chosen : "";
  return (
    <fetcher.Form
      method="post"
      noValidate
      aria-label="Change what it’s for"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="edit-occasion" />
      <input type="hidden" name="id" value={occasion.id} />
      {others.length > 0 ? (
        <CaseField
          id={`${id}-case`}
          names={names}
          picked={picked}
          onPick={setChosen}
          unpicked={caseName}
          error={errors.occasionCase}
        />
      ) : (
        // One with no Case has none to change unless its Type lists some.
        "kept" in to &&
        (caseName !== undefined || to.kept === "unitDiffers") && (
          <p className="text-sm text-muted-foreground">
            {caseKeptText(
              to.kept,
              editing.typeNames[typeId] ?? "Its Type",
              setting.unit,
              fresh,
            )}
          </p>
        )
      )}
      <Field
        id={`${id}-date`}
        label="The day it happens or began"
        error={errors.occasionDate}
      >
        <DatePicker
          id={`${id}-date`}
          name="occasionDate"
          value={date}
          onValueChange={setDate}
          required
          aria-invalid={errors.occasionDate ? true : undefined}
        />
      </Field>
      {isIsoDate(date) && (
        <WhatItDoes
          occasion={occasion}
          next={{
            date,
            setting: others.find((one) => one.caseName === picked),
          }}
          editing={editing}
        />
      )}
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

/** Why the User can't change it. */
const cantText = ({ role, archived }: OccasionEditing) =>
  archived
    ? `${role === "worker" ? "You’re" : "They’re"} Archived, so nobody can change it.`
    : role === "worker"
      ? "Some of its time off is Approved, so only an Approver can change it."
      : "Only an Approver who can decide their time off can change it.";

/**
 * The Occasion `?for=<id>` opens, in a dialog, never said in that word: to
 * change what it's for and its date, for whoever may, or why the User can't,
 * and its History.
 */
export function OccasionDialog({
  occasion,
  history,
  editing,
  onClose,
}: {
  occasion: OccasionShown | undefined;
  history: readonly HistoryLine[];
  editing: OccasionEditing;
  onClose: () => void;
}) {
  const may = occasion !== undefined && mayChange(occasion, editing);
  return (
    <Dialog
      open={occasion !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {may ? "Change what it’s for" : "What it’s for"}
          </DialogTitle>
          <DialogDescription>
            {occasion && whatForHeading(whatForOf(occasion))}
          </DialogDescription>
        </DialogHeader>
        {occasion && may && (
          <ChangeForm
            key={occasion.id}
            occasion={occasion}
            editing={editing}
            onDone={onClose}
          />
        )}
        {occasion && !may && (
          <p className="text-sm text-muted-foreground">{cantText(editing)}</p>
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

/** Opens a card's row: "Change" where the User may, else its "History". */
export function OccasionRowActions({
  occasion,
  editing,
  onOpen,
}: {
  occasion: OccasionShown | undefined;
  editing: OccasionEditing;
  onOpen: (id: string) => void;
}) {
  if (!occasion) return null;
  const label = mayChange(occasion, editing) ? "Change" : "History";
  return (
    <Button
      size="sm"
      variant="ghost"
      className="self-start"
      aria-label={`${label}: ${whatForText(whatForOf(occasion))}`}
      onClick={() => onOpen(occasion.id)}
    >
      {label}
    </Button>
  );
}
