import {
  holidaysText,
  timesheetText,
  type Holidays,
  type Timesheet,
} from "../../lib/policies";
import { leaveYearText, type LeaveYear } from "../../lib/leave-year-setting";
import type { SetupDraft } from "./copied-policy";
import { SettingRow } from "./setting-row";

/**
 * The wizard's Base Policy step: the Leave year, Holidays and Timesheet,
 * each as the new Policy inherits it or as `setup` changes it.
 */
export function BasePolicyStep({
  setup,
  inherited,
  typeName,
  namesAbove,
  edit,
  set,
}: {
  setup: SetupDraft;
  /** What the Policies above give. */
  inherited: {
    leaveYear: LeaveYear;
    holidays: Holidays;
    timesheet: Timesheet;
  };
  typeName: (typeId: string) => string | undefined;
  /** Whose each of those is said to be. */
  namesAbove: Record<"leaveYear" | "holidays" | "timesheet", string>;
  edit: (part: string) => () => void;
  set: (patch: Partial<SetupDraft>) => void;
}) {
  return (
    <ul className="flex flex-col gap-2">
      <SettingRow
        label="Leave year starts"
        inherited={leaveYearText(inherited.leaveYear)}
        changed={setup.leaveYear ? leaveYearText(setup.leaveYear) : undefined}
        parentName={namesAbove.leaveYear}
        onEdit={edit("leaveYear")}
        onKeep={() => set({ leaveYear: null })}
      />
      <SettingRow
        label="Holidays"
        inherited={holidaysText(inherited.holidays, typeName)}
        changed={
          setup.holidays ? holidaysText(setup.holidays, typeName) : undefined
        }
        parentName={namesAbove.holidays}
        onEdit={edit("holidays")}
        onKeep={() => set({ holidays: null })}
      />
      <SettingRow
        label="Timesheet"
        inherited={timesheetText(inherited.timesheet)}
        changed={setup.timesheet ? timesheetText(setup.timesheet) : undefined}
        parentName={namesAbove.timesheet}
        onEdit={edit("timesheet")}
        onKeep={() => set({ timesheet: null })}
      />
    </ul>
  );
}
