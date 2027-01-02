import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";

import {
  actualDateName,
  type ArrivalKind,
  type ArrivalShown,
  arrivalText,
  mostChildren,
} from "../lib/arrivals";
import { yourApproversAre } from "../lib/approvers";
import { newArrivalChoice, type TimeOffField } from "../lib/time-off-forms";
import { PageNote } from "./page-note";
import { Choice } from "./field";

import type { ArrivalDraft } from "../lib/time-off-forms";

export function WhichArrival({
  arrivals,
  value,
  onChange,
  error,
}: {
  arrivals: readonly ArrivalShown[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
}) {
  return (
    <Choice
      name="arrival"
      label="Which Arrival?"
      value={value}
      onChange={onChange}
      options={[
        ...arrivals.map((arrival) => ({
          value: arrival.id,
          label: arrivalText(arrival),
          ...(!arrival.shown && {
            hint: "All its Leave was Declined or Cancelled. Choosing it shows it again.",
          }),
        })),
        { value: newArrivalChoice, label: "A new one" },
      ]}
      error={error}
    />
  );
}

export function NewArrivalFields({
  id,
  value,
  onChange,
  errors,
  actualMax,
}: {
  id: string;
  value: ArrivalDraft;
  onChange: (value: ArrivalDraft) => void;
  errors: Partial<Record<TimeOffField, string>>;
  actualMax?: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Choice
        name="kind"
        label="What is it?"
        value={value.kind}
        onChange={(kind: ArrivalKind) => onChange({ ...value, kind })}
        options={[
          { value: "birth", label: "Birth" },
          {
            value: "placement",
            label: "Placement",
            hint: "Adoption, or fostering to adopt",
          },
        ]}
      />
      <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
        <FormField
          name="expectedDate"
          id={`${id}-expected`}
          label={value.kind === "birth" ? "Due date" : "Expected date"}
          {...(errors.expectedDate && { error: errors.expectedDate })}
        >
          {(control) => (
            <DatePicker
              {...control}
              name="expectedDate"
              value={value.expectedDate}
              onValueChange={(expectedDate) =>
                onChange({ ...value, expectedDate })
              }
              required
            />
          )}
        </FormField>
        <FormField
          name="children"
          id={`${id}-children`}
          label="How many children"
          {...(errors.children && { error: errors.children })}
        >
          {(control) => (
            <Input
              {...control}
              name="children"
              type="number"
              min={1}
              max={mostChildren}
              value={value.children}
              onChange={(event) =>
                onChange({ ...value, children: event.target.value })
              }
            />
          )}
        </FormField>
        {actualMax !== undefined && (
          <FormField
            name="actualDate"
            id={`${id}-actual`}
            label={actualDateName(value.kind)}
            {...(errors.actualDate && { error: errors.actualDate })}
          >
            {(control) => (
              <DatePicker
                {...control}
                name="actualDate"
                value={value.actualDate}
                max={actualMax}
                placeholder="Not yet"
                onValueChange={(actualDate) =>
                  onChange({ ...value, actualDate })
                }
              />
            )}
          </FormField>
        )}
      </div>
    </div>
  );
}

/**
 * Who will see a new Arrival, said before it's sent: the Worker's
 * Approvers, and nobody else.
 */
export function WhoSees({ recordingFor }: { recordingFor?: string }) {
  return (
    <PageNote>
      {recordingFor === undefined
        ? `All your Approvers will see this Arrival: its kind, dates and how many children. ${yourApproversAre} Nobody else will.`
        : `${recordingFor} and all their Approvers will see this Arrival: its kind, dates and how many children. Nobody else will.`}
    </PageNote>
  );
}
