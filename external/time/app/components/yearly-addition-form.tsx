import { type Country, countryName } from "@poc/ui/lib/countries";

import { type Entitlement, yearlyJoins } from "../lib/balances";
import { useDialogForm } from "../lib/dialog-form";
import { signedText } from "../lib/entitlement-text";
import type { TypeEntitlement } from "../lib/entitlements";
import {
  type LeaveYearBounds,
  leaveYearHolding,
  type WorkerLeaveYears,
} from "../lib/leave-year";
import { leaveYearDatesText } from "../lib/leave-year-names";
import { toastFields } from "../lib/time-off-toasts";
import { inText } from "../lib/place-names";
import type { LeaveYearUnit } from "../lib/policies";
import {
  earnedForNext,
  figuresClass,
  useYearlyFields,
  useYearlyPreview,
  yearsFrom,
} from "../lib/yearly-addition-form";
import {
  Buttons,
  FormError,
  HiddenFields,
} from "./policy-dialogs/dialog-parts";
import { YearlyFields, YearSoFar } from "./yearly-addition-fields";

/** What giving a Worker a Yearly addition needs beyond an Adjustment. */
export interface YearlyGiving {
  /** The one they're in, which it's kept for. */
  country: Country;
  leaveYears: WorkerLeaveYears;
}

const AdjustmentsIn = ({
  entitlement: { adjustments = [] },
  unit,
}: {
  entitlement: Entitlement;
  unit: LeaveYearUnit;
}) => (
  <span className="block text-xs text-muted-foreground">
    {adjustments.length === 0
      ? "No Adjustments"
      : adjustments.map((adjustment) => (
          <span key={adjustment.id} className="block">
            {signedText(adjustment.days, unit)} “{adjustment.reason}”,{" "}
            {adjustment.madeBy.name}
          </span>
        ))}
  </span>
);

export function YearlyAdditionForm({
  cell: { worker, entitlement, current, next },
  giving: { country, leaveYears },
  today,
  close,
}: {
  cell: {
    worker: { id: string; name: string };
    entitlement: TypeEntitlement;
    current: LeaveYearBounds;
    next: LeaveYearBounds;
  };
  giving: YearlyGiving;
  today: string;
  close: () => void;
}) {
  const { fetcher, form, saving, errors } = useDialogForm(close);
  const { unit, type, closed } = entitlement;
  // This one, unless its Carry-over is fixed.
  const years = yearsFrom(
    leaveYears,
    closed.current ? next : leaveYearHolding(leaveYears, today).bounds,
  );
  const fields = useYearlyFields(unit, {
    firstYear: years[0]!.start,
    // Never filled in: it mustn't run on, or stop, by accident.
    lastYear: "",
    reason: "",
  });
  const about = { workerId: worker.id, typeId: type.id, country, unit };
  const after = useYearlyPreview(
    "preview-yearly-addition",
    fields.asked && { ...about, ...fields.asked },
  )?.now;

  return (
    <fetcher.Form
      ref={form}
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Yearly addition"
      className="flex flex-col gap-4"
    >
      <p className="text-sm">
        It counts only while they’re in {inText(countryName(country))}, and
        again if they move away and back.
      </p>
      <HiddenFields
        fields={{
          intent: "add-yearly-addition",
          ...about,
          ...toastFields(
            "give",
            `${worker.name} a Yearly addition to ${type.name}`,
          ),
        }}
      />
      <YearlyFields
        workerName={worker.name}
        unit={unit}
        firstYears={years}
        lastYears={years}
        fields={fields}
        errors={errors}
      />
      <div className={figuresClass}>
        <p className="text-xs text-muted-foreground">
          {type.name}{" "}
          {entitlement.current.forNextYear || entitlement.next.forNextYear
            ? earnedForNext
            : "Entitlement"}{" "}
          with it, and the Adjustments already in it: is any for the same thing?
        </p>
        <ul
          aria-label="Adjustments and Entitlement"
          aria-live="polite"
          className="divide-y"
        >
          <YearSoFar
            label={`This Leave year, ${leaveYearDatesText(current)}`}
            days={yearlyJoins(entitlement.current)}
            unit={unit}
            after={after?.current}
          >
            <AdjustmentsIn entitlement={entitlement.current} unit={unit} />
          </YearSoFar>
          <YearSoFar
            label={`Next Leave year, ${leaveYearDatesText(next)}`}
            days={yearlyJoins(entitlement.next)}
            unit={unit}
            after={after?.next}
          >
            <AdjustmentsIn entitlement={entitlement.next} unit={unit} />
          </YearSoFar>
        </ul>
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Give" onCancel={close} />
    </fetcher.Form>
  );
}
