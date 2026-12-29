import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useId, useRef, useState } from "react";

import type { DayCount } from "../../lib/day-counts";
import { caseDifferences, givesLess } from "../../lib/case-differences";
import {
  caseAmountText,
  caseCountText,
  caseField,
  casesIn,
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
  type Type,
  type TypeSettings,
  unitNames,
} from "../../lib/policies";
import { partFields } from "../../lib/type-settings/parts";
import { AboveGives, AddedTag } from "../case-marks";
import { CaseLine } from "./case-line";
import {
  casesDescription,
  casesTitle,
  caseValuesOf,
  editedCaseOf,
  newCase,
  typedCaseOf,
} from "./case-values";
import { Buttons, FormDialog, FormError, LessThanNote } from "./dialog-parts";
import type { NamedPolicy } from "./dialog-values";
import { useDialogScroll, useInPage, usePageForm } from "./page-form";
import { inText, possessive } from "../../lib/place-names";

/**
 * Sets the Cases of `type`, counted per Occasion, in `policy` (ADR 0103).
 * Where the Policy sets none of the Type's settings, saving copies the rest
 * from the layer above, which it says.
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
          dayCount={counting.dayCount}
          sends={partFields("cases", { unit: counting.unit })}
          cases={cases}
          above={above}
          note={
            copied
              ? `Copied from ${inText(above.from.name)}. Saving sets all of ${type.name}’s settings here, so later changes to ${possessive(above.from.name)} won’t reach it.`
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
 * each, one open at a time. The Type's other settings stay as they are;
 * with `check`, it checks them for a Policy set up in one go, writing
 * nothing. With `onBack`, it sends those typed in the Type's own dialog too,
 * and what's wrong there is said here, with the way back.
 *
 * Where the layer above lists Cases too, each that differs is marked, those
 * left out are listed to add back, and the list can start again from that
 * layer's. Where this gives less than it, by Case or not, a note says how,
 * never a refusal.
 */
export function CasesForm({
  type,
  unit,
  dayCount,
  sends,
  cases,
  blank = false,
  above,
  note,
  close,
  check,
  onBack,
  shown,
  typedBefore,
}: {
  type: Type;
  unit: OccasionUnit;
  /** Which days they count, in calendar days. */
  dayCount: DayCount | undefined;
  /**
   * The fields sent with the list: those of the Type's own dialog as typed,
   * or, from its own row, that it sends its Cases alone (`partFields`).
   */
  sends: Record<string, string>;
  /** Those it starts from: a new one, open, where there are none. */
  cases: readonly OccasionCase[];
  /** Whether their amounts start blank, the Type now being in another unit. */
  blank?: boolean;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  note?: string | undefined;
  close: () => void;
  check?: FormCheck<TypeSettings> | undefined;
  /** Goes back, told whether anything here or in the Type's own has changed. */
  onBack?: (typed: boolean) => void;
  /** Whether it shows: it's kept, hidden, behind the Type's own. */
  shown?: boolean;
  /** Whether anything in the Type's own has changed. */
  typedBefore?: boolean;
}) {
  const { fetcher, saving, invalid, errors } = useDialogForm(close, check);
  const next = useRef(Math.max(cases.length, 1));
  const [edited, setEdited] = useState(() =>
    cases.length === 0
      ? [newCase(0)]
      : cases.map((one, key) => editedCaseOf(one, key, unit, blank)),
  );
  const typed = casesValues(edited.map(caseValuesOf));
  const inPage = useInPage();
  const { form } = usePageForm({
    saving,
    invalid,
    hasSteps: false,
    sends: typed,
    onBack,
    ...(shown !== undefined && { shown }),
    ...(typedBefore !== undefined && { typedBefore }),
  });
  const scroll = useDialogScroll("max-h-[55vh] overflow-y-auto");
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

  const aboveCounting =
    above?.settings.counting.per === "occasion"
      ? above.settings.counting
      : undefined;
  const aboveList = casesIn(above?.settings);
  const own = edited.map((one) => typedCaseOf(one, unit));
  const differences =
    aboveList && caseDifferences({ unit, cases: own }, aboveList);
  const less = aboveCounting
    ? givesLess({ unit, dayCount, gives: { cases: own } }, aboveCounting)
    : [];
  // In another unit, the layer above's amounts are said afresh here.
  const otherUnit = aboveList !== undefined && aboveList.unit !== unit;
  const [afresh, setAfresh] = useState(blank);
  const copyOf = (one: OccasionCase) =>
    editedCaseOf(one, next.current++, unit, otherUnit);
  const addBack = (one: OccasionCase) => {
    const back = copyOf(one);
    setEdited((all) => [...all, back]);
    if (otherUnit) {
      setAfresh(true);
      setOpen(back.key);
    }
  };
  const startAgain = (from: readonly OccasionCase[]) => {
    setEdited(from.map(copyOf));
    setOpen(undefined);
    if (otherUnit) setAfresh(true);
  };

  return (
    <form
      ref={form}
      // The action is the authority, its errors shown by each Case.
      noValidate
      aria-label={`${type.name}’s Cases`}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setSent(edited.map(({ key }) => key));
        void fetcher.submit(
          {
            ...sends,
            ...typed,
            intent: check ? "check-type" : "set-type",
            typeId: type.id,
          },
          { method: "post", ...(check && { action: check.action }) },
        );
      }}
    >
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      {afresh && (
        <p className="text-xs font-medium text-amber-700">
          Counted in {unitNames[unit].toLowerCase()} now, each amount is said
          afresh.
        </p>
      )}
      <ol
        aria-label="Cases"
        className={cn("-mx-1 flex flex-col gap-2 px-1", scroll)}
      >
        {edited.map((one, index) => (
          <CaseLine
            key={one.key}
            one={one}
            unit={unit}
            open={open === one.key}
            isFirst={index === 0}
            isLast={index === edited.length - 1}
            marks={differences?.cases[index]!.added && <AddedTag />}
            was={
              above && (
                <AboveGives
                  name={above.from.name}
                  was={differences?.cases[index]!.was}
                />
              )
            }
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
      {above && aboveList && differences && differences.leftOut.length > 0 && (
        <LeftOut
          name={above.from.name}
          cases={differences.leftOut}
          unit={aboveList.unit}
          full={edited.length >= mostCases}
          onAddBack={addBack}
        />
      )}
      {above && <LessThanNote name={above.from.name} less={less} />}
      {[...new Set(elsewhere)].map((message) => (
        <FormError key={message}>{message}</FormError>
      ))}
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {onBack && !inPage && (
          <Button
            type="button"
            variant="outline"
            // In a dialog, nothing asks what's been typed.
            onClick={() => onBack(false)}
          >
            Back
          </Button>
        )}
        {above && aboveList && (
          <Button
            type="button"
            variant="outline"
            onClick={() => startAgain(aboveList.cases)}
          >
            Start again from {possessive(above.from.name)}
          </Button>
        )}
      </Buttons>
    </form>
  );
}

/** The Cases of the layer above, `name`, that a list leaves out, each to add back. */
function LeftOut({
  name,
  cases,
  unit,
  full,
  onAddBack,
}: {
  name: string;
  cases: readonly OccasionCase[];
  unit: OccasionUnit;
  /** Whether the list has no room for another. */
  full: boolean;
  onAddBack: (one: OccasionCase) => void;
}) {
  const id = useId();
  const scroll = useDialogScroll("max-h-32 overflow-y-auto");
  return (
    <div className="flex flex-col gap-1 text-xs">
      <span id={id} className="font-medium">
        {caseCountText(cases.length)} of {possessive(name)} not here
      </span>
      <ul aria-labelledby={id} className={cn("flex flex-col gap-1", scroll)}>
        {cases.map((one) => (
          <li key={one.name} className="flex items-baseline gap-2">
            <span className="min-w-0 break-words text-muted-foreground">
              {one.name}, {caseAmountText(one, unit)}
            </span>
            <button
              type="button"
              className="shrink-0 rounded underline disabled:opacity-50"
              aria-label={`Add it back: ${one.name}`}
              disabled={full}
              onClick={() => onAddBack(one)}
            >
              Add it back
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
