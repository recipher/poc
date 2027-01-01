import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { useId } from "react";

import {
  occasionFiguresOf,
  occasionLineText,
  type OccasionReader,
  sameDateText,
  whatForOf,
} from "../lib/occasion-figures";
import {
  type FixedOccasionSetting,
  isSameAgain,
  type OccasionShown,
  whatForText,
} from "../lib/occasions";
import { yourApproversAre } from "../lib/approvers";
import { newOccasionChoice, type TimeOffField } from "../lib/time-off-forms";
import { PageNote } from "./page-note";
import { Choice } from "./field";

export function WhatItsFor({
  occasions,
  worker,
  fresh,
  which,
  onWhich,
  caseName,
  onCaseName,
  date,
  onDate,
  errors,
  recordingFor,
}: {
  occasions: readonly OccasionShown[];
  worker: OccasionReader;
  fresh: readonly FixedOccasionSetting[];
  which: string;
  onWhich: (which: string) => void;
  caseName: string;
  onCaseName: (caseName: string) => void;
  date: string;
  onDate: (date: string) => void;
  errors: Partial<Record<TimeOffField, string>>;
  recordingFor?: string | undefined;
}) {
  const id = useId();
  const isNew = occasions.length === 0 || which === newOccasionChoice;
  const names = fresh.flatMap(({ caseName }) =>
    caseName === undefined ? [] : [caseName],
  );
  // One no longer listed is one to choose afresh.
  const picked = names.includes(caseName) ? caseName : "";
  const what = { date, ...(picked && { caseName: picked }) };
  return (
    <>
      {occasions.length === 0 ? (
        <input type="hidden" name="occasion" value={newOccasionChoice} />
      ) : (
        <Choice
          name="occasion"
          label="Is it for something already here?"
          value={which}
          onChange={onWhich}
          options={[
            ...occasions.map((occasion) => ({
              value: occasion.id,
              label: whatForText(whatForOf(occasion)),
              hint: occasionLineText(occasionFiguresOf(occasion, worker)),
            })),
            { value: newOccasionChoice, label: "No, something new" },
          ]}
          error={errors.occasion}
        />
      )}
      {isNew && (
        <>
          {names.length > 0 && (
            <CaseField
              id={`${id}-case`}
              names={names}
              picked={picked}
              onPick={onCaseName}
              error={errors.occasionCase}
            />
          )}
          <OccasionDate
            id={`${id}-date`}
            value={date}
            onChange={onDate}
            error={errors.occasionDate}
          />
          {(names.length === 0 || picked) &&
            occasions.some((one) => isSameAgain(whatForOf(one), what)) && (
              <p
                role="status"
                className="text-sm font-medium text-warning-text"
              >
                {sameDateText}
              </p>
            )}
          <PageNote>
            {recordingFor === undefined
              ? `All your Approvers will see what this is for and its date. ${yourApproversAre} Nobody else will.`
              : `${recordingFor} and all their Approvers will see what this is for and its date. Nobody else will.`}
          </PageNote>
        </>
      )}
    </>
  );
}

/**
 * "What is it for?": the Cases in `names`, in their order, sent as
 * `occasionCase`, and with none `picked`, "Choose", or `unpicked`.
 */
export function CaseField({
  id,
  names,
  picked,
  onPick,
  unpicked = "Choose",
  error,
}: {
  id: string;
  names: readonly string[];
  picked: string;
  onPick: (caseName: string) => void;
  unpicked?: string | undefined;
  error: string | undefined;
}) {
  return (
    <FormField
      name="occasionCase"
      id={id}
      label="What is it for?"
      {...(error && { error })}
    >
      {(control) => (
        <>
          <input type="hidden" name="occasionCase" value={picked} />
          <Select value={picked} onValueChange={onPick}>
            <SelectTrigger {...control} className="w-full">
              <SelectValue placeholder={unpicked} />
            </SelectTrigger>
            <SelectContent>
              {names.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      )}
    </FormField>
  );
}

/** The day an Occasion happens or began, sent as `occasionDate`. */
export function OccasionDate({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (date: string) => void;
  error: string | undefined;
}) {
  return (
    <FormField
      name="occasionDate"
      id={id}
      label="The day it happens or began"
      {...(error && { error })}
    >
      {(control) => (
        <DatePicker
          {...control}
          name="occasionDate"
          value={value}
          onValueChange={onChange}
          required
        />
      )}
    </FormField>
  );
}
