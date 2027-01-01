import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { cn } from "@poc/ui/lib/utils";
import { useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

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
import {
  type FormCheck,
  refusedAs,
  useDialogForm,
} from "../../lib/dialog-form";
import type { Resolved } from "../../lib/effective-policy";
import {
  mostCases,
  type OccasionUnit,
  type PolicyEntry,
  type Type,
  type TypeSettings,
  unitNames,
} from "../../lib/policies";
import { checkPart } from "../../lib/policy-checks";
import {
  isPart,
  partFields,
  type Standing,
} from "../../lib/type-settings/parts";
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
import {
  Buttons,
  FormDialog,
  FormError,
  StickyFoot,
  HiddenFields,
  LessThanNote,
} from "./dialog-parts";
import { type NamedPolicy, standingOf } from "./dialog-values";
import { useDialogScroll, useInPage, usePageForm } from "./page-form";
import { inText, possessive } from "../../lib/place-names";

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
  entry: PolicyEntry | undefined;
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
          standing={standingOf(entry, above)}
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

/** What a Case's line has that can be wrong, in order. */
const caseFields = [
  "name",
  "occasionAllowance",
  "deadlineBy",
  "deadlineCount",
  "deadlineUnit",
  "mostBlocks",
];

const lineOf = (key: number, field: string) => `case-${key}-${field}`;

/** `errors` of Cases in the order of their `keys`, each by its line, wherever that has moved to. */
const byLine = (
  errors: Partial<Record<string, string>>,
  keys: readonly number[],
) =>
  Object.fromEntries(
    Object.entries(errors).map(([field, message]) => {
      const at = keys.findIndex((_, index) =>
        field.startsWith(caseField(index, "")),
      );
      return [
        at < 0
          ? field
          : lineOf(keys[at]!, field.slice(caseField(at, "").length)),
        message,
      ];
    }),
  ) as Record<string, string>;

export function CasesForm({
  type,
  unit,
  dayCount,
  sends,
  standing,
  cases,
  blank = false,
  above,
  note,
  close,
  check: setup,
  onBack,
  shown,
  typedBefore,
}: {
  type: Type;
  unit: OccasionUnit;
  dayCount: DayCount | undefined;
  sends: Record<string, string>;
  standing: Standing;
  cases: readonly OccasionCase[];
  blank?: boolean;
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
  const { fetcher, saving, invalid, errors } = useDialogForm(close, setup);
  const next = useRef(Math.max(cases.length, 1));
  const [edited, setEdited] = useState(() =>
    cases.length === 0
      ? [newCase(0)]
      : cases.map((one, key) => editedCaseOf(one, key, unit, blank)),
  );
  const typed = casesValues(edited.map(caseValuesOf));
  const inPage = useInPage();
  // The keys in the order last sent, which the server's errors are in.
  const [sent, setSent] = useState<readonly number[]>([]);
  const server = useMemo(
    () =>
      invalid &&
      refusedAs({ ...invalid, errors: byLine(invalid.errors, sent) }),
    [invalid, sent],
  );
  const keys = edited.map(({ key }) => key);
  const fieldsIn = (key: number) =>
    caseFields.map((field) => lineOf(key, field));
  const part = isPart(sends.part) ? sends.part : "cases";
  const check = ({ cases = "" }: Record<string, string>) =>
    byLine(
      checkPart(
        type.id,
        part,
        { ...sends, occasionGives: "cases", cases },
        standing,
      ),
      keys,
    );
  const checks = useInlineChecks<string>({
    fields: keys.flatMap(fieldsIn),
    idPrefix: "cases",
    check,
    server,
  });
  const { form } = usePageForm({
    saving,
    invalid,
    toFix: checks.toFix,
    hasSteps: false,
    sends: typed,
    onBack,
    ...(shown !== undefined && { shown }),
    ...(typedBefore !== undefined && { typedBefore }),
  });
  const [open, setOpen] = useState<number | undefined>(
    cases.length === 0 ? 0 : undefined,
  );
  const isWrong = (key: number) =>
    fieldsIn(key).some((field) => checks.field(field).error !== undefined);
  /** Opens the first Case that's wrong and goes to what is, as one that's closed has no fields to go to. */
  const goToWrong = () => {
    const found = check(typed);
    for (const key of keys) {
      const wrong = fieldsIn(key).find((field) => found[field]);
      if (!wrong) continue;
      flushSync(() => setOpen(key));
      document.getElementById(checks.field(wrong).id)?.focus();
      return;
    }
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
      {...checks.form}
      aria-label={`${type.name}’s Cases`}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        checks.form.onSubmit(event);
        if (event.defaultPrevented) return goToWrong();
        event.preventDefault();
        setSent(keys);
        void fetcher.submit(
          {
            ...sends,
            ...typed,
            intent: setup ? "check-type" : "set-type",
            typeId: type.id,
            name: type.name,
          },
          { method: "post", ...(setup && { action: setup.action }) },
        );
      }}
    >
      {note && <p className="text-xs font-medium text-warning-text">{note}</p>}
      {afresh && (
        <p className="text-xs font-medium text-warning-text">
          Counted in {unitNames[unit].toLowerCase()} now, each amount is said
          afresh.
        </p>
      )}
      <HiddenFields fields={{ cases: typed.cases }} />
      <ol
        aria-label="Cases"
        className="relative -mx-1 flex flex-col gap-2 px-1"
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
            field={(field) => checks.field(lineOf(one.key, field))}
            wrong={isWrong(one.key)}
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
      <StickyFoot>
        {[...new Set(elsewhere)].map((message) => (
          <FormError key={message}>{message}</FormError>
        ))}
        <Buttons
          saving={saving}
          label={setup ? "Done" : "Save"}
          onCancel={close}
        >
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
      </StickyFoot>
    </form>
  );
}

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
