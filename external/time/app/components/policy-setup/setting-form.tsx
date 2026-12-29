import type { ListedPolicy } from "../../data/policies-data";
import {
  countsPerLeaveYearIn,
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
  resolveType,
  scalesUpIn,
} from "../../lib/effective-policy";
import { replacedBy } from "../../lib/hidden-types";
import { previewedTypesIn } from "../../lib/leave-year-preview";
import type { PolicyEntry, Type } from "../../lib/policies";
import { HolidaysDialog } from "../policy-dialogs/holidays-dialog";
import { LeaveYearDialog } from "../policy-dialogs/leave-year-dialog";
import { StepsDialog } from "../policy-dialogs/steps-dialog";
import { TimesheetDialog } from "../policy-dialogs/timesheet-dialog";
import { TypeSettingsDialog } from "../policy-dialogs/type-settings-dialog";
import type { GridLayer } from "../policy-grid";
import type { SetupDraft } from "./copied-policy";
import { type BasePart, stepsPart } from "./use-policy-setup";

/** Nothing: the page, not the form, decides when it goes. */
const stays = () => undefined;

/**
 * The form of `part`, a setting of `policy` or a Type's Steps, as its dialog
 * on the Policy's page has it, checking its fields at `action` and writing
 * nothing: it shows in the page, inside a `PageFormContext`.
 */
export function SettingForm({
  part,
  policy,
  above,
  types,
  others,
  typeName,
  today,
  action,
  onSet,
  onSetType,
}: {
  part: string;
  policy: GridLayer;
  above: GridLayer[];
  /** The Types the Policy may set. */
  types: Type[];
  /** Every other Policy. */
  others: readonly ListedPolicy[];
  typeName: (typeId: string) => string | undefined;
  today: string;
  action: string;
  /** Takes what a setting that isn't a Type's comes to, once checked. */
  onSet: (patch: Partial<Pick<SetupDraft, BasePart>>) => void;
  /** Takes what a Type's settings come to, once checked. */
  onSetType: (typeId: string, entry: PolicyEntry) => void;
}) {
  const stack = [...above, policy];
  const shown = { policy, open: true, onOpenChange: stays };
  if (part === "leaveYear") {
    return (
      <LeaveYearDialog
        {...shown}
        above={resolveLeaveYear(above)}
        types={previewedTypesIn(stack, types)}
        today={today}
        check={{ action, done: (leaveYear) => onSet({ leaveYear }) }}
      />
    );
  }
  if (part === "holidays") {
    return (
      <HolidaysDialog
        {...shown}
        above={resolveHolidays(above)}
        types={types.filter(({ id }) => countsPerLeaveYearIn(stack, id))}
        typeName={typeName}
        check={{ action, done: (holidays) => onSet({ holidays }) }}
      />
    );
  }
  if (part === "timesheet") {
    return (
      <TimesheetDialog
        {...shown}
        above={resolveTimesheet(above)}
        today={today}
        check={{ action, done: (timesheet) => onSet({ timesheet }) }}
      />
    );
  }
  const type = types.find(({ id }) => id === part || stepsPart(id) === part);
  if (!type) return null;
  const ofType = {
    ...shown,
    type,
    entry: policy.entries[type.id],
    above: resolveType(above, type.id),
    check: {
      action,
      done: (entry: PolicyEntry) => onSetType(type.id, entry),
    },
  };
  return part === type.id ? (
    <TypeSettingsDialog
      {...ofType}
      typeName={typeName}
      types={types}
      leaveYear={resolveLeaveYear(stack).leaveYear}
      yearsScaleUp={scalesUpIn(stack, types)}
      replaces={replacedBy(others, policy).includes(type.id)}
    />
  ) : (
    <StepsDialog {...ofType} />
  );
}
