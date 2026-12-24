import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { useRef, useState } from "react";

import {
  caseCountText,
  caseField,
  casesOf,
  casesValues,
  type OccasionCase,
} from "../../lib/cases";
import { type FormCheck, useDialogForm } from "../../lib/dialog-form";
import type { Resolved } from "../../lib/effective-policy";
import {
  mostCases,
  type OccasionUnit,
  type PolicyEntry,
  settingsValues,
  type Type,
  type TypeSettings,
  unitNames,
} from "../../lib/policies";
import { CaseLine } from "./case-line";
import {
  casesDescription,
  casesTitle,
  caseValuesOf,
  editedCaseOf,
  newCase,
} from "./case-values";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import type { NamedPolicy } from "./dialog-values";

/**
 * Sets the Cases of `type`, counted per Occasion, in `policy` (ADR 0103).
 * The list is part of the Type's whole set of settings, so saving sets all
 * of them here, copied from the layer above where the Policy sets none,
 * which it says.
 */
export function CasesDialog({
  type,
  policy,
  entry,
  above,
  open,
  onOpenChange,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const settings = entry && entry !== "withdrawn" ? entry : above?.settings;
  const counting =
    settings?.counting.per === "occasion" ? settings.counting : undefined;
  const cases = counting && casesOf(counting.gives);
  const copied = entry === undefined && above;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={casesTitle(type, policy)}
      description={casesDescription}
    >
      {open && settings && counting && cases && (
        <CasesForm
          type={type}
          unit={counting.unit}
          rest={settingsValues(settings)}
          cases={cases}
          note={
            copied
              ? `Copied from ${above.from.name}. Saving sets all of ${type.name}’s settings here, so later changes to ${above.from.name}’s won’t reach it.`
              : undefined
          }
          close={() => onOpenChange(false)}
        />
      )}
    </FormDialog>
  );
}

/**
 * The form for a list of Cases, in `unit`, in the Worker's order: a line
 * each, one open at a time. It sends the Type's other settings, `rest`,
 * with it, set together; with `check`, checking them for a Policy set up in
 * one go, writing nothing. With `onBack`, `rest` is as typed in the Type's
 * own dialog, and what's wrong there is said here, with the way back.
 */
export function CasesForm({
  type,
  unit,
  rest,
  cases,
  blank = false,
  note,
  close,
  check,
  onBack,
}: {
  type: Type;
  unit: OccasionUnit;
  /** The fields of the Type's other settings. */
  rest: Record<string, string>;
  /** Those it starts from: a new one, open, where there are none. */
  cases: readonly OccasionCase[];
  /** Whether their amounts start blank, the Type now being in another unit. */
  blank?: boolean;
  note?: string | undefined;
  close: () => void;
  check?: FormCheck<TypeSettings> | undefined;
  onBack?: () => void;
}) {
  const { fetcher, saving, errors } = useDialogForm(close, check);
  const next = useRef(Math.max(cases.length, 1));
  const [edited, setEdited] = useState(() =>
    cases.length === 0
      ? [newCase(0)]
      : cases.map((one, key) => editedCaseOf(one, key, unit, blank)),
  );
  const [open, setOpen] = useState<number | undefined>(
    cases.length === 0 ? 0 : undefined,
  );
  // The keys in the order last sent, which the errors' places are in.
  const [sent, setSent] = useState<readonly number[]>([]);
  const errorsOf = (key: number) => {
    const prefix = caseField(sent.indexOf(key), "");
    return Object.fromEntries(
      Object.entries(errors).flatMap(([field, message]) =>
        field.startsWith(prefix) ? [[field.slice(prefix.length), message]] : [],
      ),
    );
  };
  const elsewhere = Object.entries(errors).flatMap(([field, message]) =>
    message === undefined || field.startsWith("cases.") ? [] : [message],
  );

  const move = (from: number, by: -1 | 1) =>
    setEdited((all) => {
      const moved = [...all];
      const [one] = moved.splice(from, 1);
      moved.splice(from + by, 0, one!);
      return moved;
    });
  const add = () => {
    const key = next.current++;
    setEdited((all) => [...all, newCase(key)]);
    setOpen(key);
  };

  return (
    <form
      // The action is the authority, its errors shown by each Case.
      noValidate
      aria-label={`${type.name}’s Cases`}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setSent(edited.map(({ key }) => key));
        void fetcher.submit(
          {
            ...rest,
            ...casesValues(edited.map(caseValuesOf)),
            intent: check ? "check-type" : "set-type",
            typeId: type.id,
          },
          { method: "post", ...(check && { action: check.action }) },
        );
      }}
    >
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      {blank && (
        <p className="text-xs font-medium text-amber-700">
          Counted in {unitNames[unit].toLowerCase()} now, each amount is said
          afresh.
        </p>
      )}
      <ol
        aria-label="Cases"
        className="-mx-1 flex max-h-[55vh] flex-col gap-2 overflow-y-auto px-1"
      >
        {edited.map((one, index) => (
          <CaseLine
            key={one.key}
            one={one}
            unit={unit}
            open={open === one.key}
            isFirst={index === 0}
            isLast={index === edited.length - 1}
            errors={errorsOf(one.key)}
            onToggle={() => setOpen(open === one.key ? undefined : one.key)}
            onChange={(to) =>
              setEdited((all) =>
                all.map((was) =>
                  was.key === one.key ? { ...was, ...to } : was,
                ),
              )
            }
            onMove={(by) => move(index, by)}
            onRemove={() => {
              setEdited((all) => all.filter(({ key }) => key !== one.key));
              setOpen(undefined);
            }}
          />
        ))}
      </ol>
      <div className="flex items-center gap-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={edited.length >= mostCases}
          onClick={add}
        >
          <PlusIcon aria-hidden className="size-4" />
          Add a Case
        </Button>
        <span className="text-xs text-muted-foreground">
          {caseCountText(edited.length)} of up to {mostCases}
        </span>
      </div>
      {[...new Set(elsewhere)].map((message) => (
        <FormError key={message}>{message}</FormError>
      ))}
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {onBack && (
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
        )}
      </Buttons>
    </form>
  );
}
