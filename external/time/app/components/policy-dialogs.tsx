import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState, type ReactNode } from "react";

import type {
  Resolved,
  ResolvedHolidays,
  ResolvedTimesheet,
} from "../lib/effective-policy";
import {
  byCounting,
  carryOverExample,
  carryOverExpiryMonths,
  daysText,
  entrySummary,
  familyDefaults,
  familyNames,
  families,
  holidaysText,
  timesheetText,
  mostBackdatingDays,
  monthNames,
  monthsText,
  noCarryOver,
  leaveYearText,
  protectedExpiryMonths,
  protectorField,
  protectorValues,
  settingsValues,
  type CarryOverRule,
  type Family,
  type HolidaysKind,
  type LeaveYear,
  type PolicyEntry,
  type Protector,
  type TimesheetState,
  type TypeSettings,
  type Type,
} from "../lib/policies";
import { tickClass, useDialogForm } from "../lib/dialog-form";
import type { GridLayer } from "./policy-grid";

/** A refusal that belongs to no one field, above the form's buttons. */
export function FormError({ children }: { children?: string }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}
    </p>
  ) : null;
}

/** A dialog of one of the Policy page's forms. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Save and Cancel, at the foot of a dialog's form. */
export function Buttons({
  saving,
  label = "Save",
  onCancel,
  children,
}: {
  saving: boolean;
  label?: string;
  onCancel: () => void;
  children?: ReactNode;
}) {
  return (
    <DialogFooter className="sm:justify-between">
      <div className="flex gap-2">{children}</div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {label}
        </Button>
      </div>
    </DialogFooter>
  );
}

/**
 * Adds a Type, with its name and Family, or renames `type`, whose Family
 * never changes. Neither offers it anywhere new.
 */
export function TypeNameDialog({
  type,
  open,
  onOpenChange,
}: {
  /** The Type to rename; none to add one. */
  type?: Type;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={type ? `Rename ${type.name}` : "Add a Type"}
      description={
        type
          ? `It stays in ${familyNames[type.family]}: a Type’s Family never changes.`
          : "No Policy offers it until one sets it. Its Family can’t change later."
      }
    >
      {open && <TypeNameForm type={type} close={close} />}
    </FormDialog>
  );
}

function TypeNameForm({ type, close }: { type?: Type; close: () => void }) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [family, setFamily] = useState<Family>(
    (values?.family as Family | undefined) ?? "leave",
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label={type ? `Rename ${type.name}` : "Add a Type"}
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={type ? "rename-type" : "add-type"}
      />
      {type && <input type="hidden" name="typeId" value={type.id} />}
      <FormField
        name="typeName"
        id={`${id}-name`}
        label="Name"
        hint="Unique across every Type, Archived ones too"
        error={errors.typeName}
      >
        {(control) => (
          <Input
            {...control}
            name="typeName"
            defaultValue={values?.typeName ?? type?.name ?? ""}
            autoComplete="off"
          />
        )}
      </FormField>
      {!type && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Family</legend>
          <div className="flex gap-4">
            {families.map((option) => (
              <label key={option} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="family"
                  value={option}
                  className={tickClass}
                  checked={family === option}
                  onChange={() => setFamily(option)}
                />
                {familyNames[option]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {family === "leave"
              ? "Planned and asked for. A Policy starts it needing approval, with no backdating, counted."
              : "Reported, not planned. A Policy starts it needing no approval, backdated without limit, not counted. Workers don’t see each other’s."}
          </p>
          {errors.family && (
            <p className="text-xs font-medium text-destructive">
              {errors.family}
            </p>
          )}
        </fieldset>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={type ? "Save" : "Add"} onCancel={close} />
    </fetcher.Form>
  );
}

/** The Policy a dialog writes to, named. */
type NamedPolicy = GridLayer;

/** A Policy's name as a dialog's title says it: "the Default Policy", "Netherlands". */
const titleName = (policy: NamedPolicy) =>
  policy.country === null ? "the Default Policy" : policy.name;

/**
 * Sets all of `type`'s settings in `policy` together: approval in
 * advance, backdating and whether it counts, with its Allowance. It starts
 * from what the Policy sets, or else what the layer above gives, or else
 * the Type's Family's settings, and says what the layer above gives. A Type
 * the Policy lists can be handed back to the layer above (in the Default,
 * no longer offered); a Country Policy can withdraw one the layer above
 * offers.
 */
export function TypeSettingsDialog({
  type,
  policy,
  entry,
  above,
  typeName,
  open,
  onOpenChange,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  /** Each Type's name, by its id. */
  typeName: (typeId: string) => string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const isDefault = policy.country === null;
  const gives = above && entrySummary(above.settings, typeName);
  const description = isDefault
    ? entry === undefined
      ? `Not offered yet: it starts from ${familyNames[type.family]}’s settings. Saving offers it to every Worker no other Policy withdraws it from.`
      : "Setting it replaces all of its settings. Applies from now on, to new requests only."
    : `${
        above
          ? `${above.from.name} gives: ${gives!.charAt(0).toLowerCase()}${gives!.slice(1)}.`
          : "Not offered by the layers above: setting it here adds it."
      } Setting it here replaces all of its settings. Applies from now on, to new requests only.`;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name} in ${titleName(policy)}`}
      description={description}
    >
      {open && (
        <TypeSettingsForm
          type={type}
          policy={policy}
          entry={entry}
          above={above}
          close={close}
        />
      )}
    </FormDialog>
  );
}

/** Whether `entry` sets its Type counting per Leave year. */
const countsPerYear = (entry: PolicyEntry) =>
  entry !== "withdrawn" &&
  byCounting(entry.counting, { none: () => false, leaveYear: () => true });

/** The protecting Types' fields among a form's `values`. */
const sentProtectors = (values: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(values).filter(([field]) =>
      field.startsWith(protectorField("")),
    ),
  );

/** What the button that hands a Type back to the layer above says. */
function handBackLabel(
  policy: NamedPolicy,
  entry: PolicyEntry,
  above: Resolved<NamedPolicy> | undefined,
) {
  if (policy.country === null) return "Stop offering";
  if (above) return `Use ${above.from.name}’s`;
  return entry === "withdrawn" ? "Stop withdrawing" : "Stop offering here";
}

function TypeSettingsForm({
  type,
  policy,
  entry,
  above,
  close,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const initial =
    entry && entry !== "withdrawn"
      ? entry
      : (above?.settings ?? familyDefaults[type.family]);
  const withdraws =
    policy.country !== null &&
    policy.accountId === null &&
    above !== undefined &&
    entry !== "withdrawn";
  const [backdating, setBackdating] = useState(
    values?.backdating ??
      (typeof initial.backdating === "number" ? "days" : initial.backdating),
  );
  const perYear = byCounting(initial.counting, {
    none: () => undefined,
    leaveYear: (counting) => counting,
  });
  const [counts, setCounts] = useState(
    values ? values.counts !== undefined : perYear !== undefined,
  );
  const approval = values ? values.approval !== undefined : initial.approval;
  const days =
    values?.backdatingDays ??
    (typeof initial.backdating === "number" ? String(initial.backdating) : "7");
  const [allowance, setAllowance] = useState(
    values?.allowance ?? String(perYear?.allowance ?? 0),
  );

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label={`${type.name}’s settings`}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-type" />
      <input type="hidden" name="typeId" value={type.id} />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="approval"
          className={tickClass}
          defaultChecked={approval}
        />
        Needs approval in advance
      </label>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-backdating`} className="text-sm font-medium">
            Backdating
          </label>
          <input type="hidden" name="backdating" value={backdating} />
          <Select value={backdating} onValueChange={setBackdating}>
            <SelectTrigger id={`${id}-backdating`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not allowed</SelectItem>
              <SelectItem value="days">Allowed up to some days</SelectItem>
              <SelectItem value="unlimited">Allowed, with no limit</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {backdating === "days" && (
          <FormField
            name="backdatingDays"
            id={`${id}-days`}
            label="Days back"
            hint={`1 to ${mostBackdatingDays}`}
            error={errors.backdatingDays}
          >
            {(control) => (
              <Input
                {...control}
                name="backdatingDays"
                type="number"
                min={1}
                max={mostBackdatingDays}
                className="w-24"
                defaultValue={days}
              />
            )}
          </FormField>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <label className="flex h-9 items-center gap-2">
          <input
            type="checkbox"
            name="counts"
            className={tickClass}
            checked={counts}
            onChange={(event) => setCounts(event.target.checked)}
          />
          Counts against an Entitlement
        </label>
        {counts && (
          <FormField
            name="allowance"
            id={`${id}-allowance`}
            label="Allowance"
            hint="Days a Leave year, in halves; 0 for none"
            error={errors.allowance}
          >
            {(control) => (
              <Input
                {...control}
                name="allowance"
                type="number"
                min={0}
                step={0.5}
                className="w-24"
                value={allowance}
                onChange={(event) => setAllowance(event.target.value)}
              />
            )}
          </FormField>
        )}
      </div>
      {counts && (
        <CarryOverFields
          initial={perYear?.carryOver ?? noCarryOver}
          values={values}
          errors={errors}
          allowance={Number(allowance)}
        />
      )}
      {/* Its Protected days, set in their own dialog, kept as they are. */}
      {Object.entries(
        values
          ? sentProtectors(values)
          : protectorValues(perYear?.carryOver.protectedBy ?? []),
      ).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      {errors.backdating && (
        <p className="text-xs font-medium text-destructive">
          {errors.backdating}
        </p>
      )}
      {entry !== undefined && countsPerYear(entry) && (
        <p className="text-xs text-muted-foreground">
          “{handBackLabel(policy, entry, above)}” drops all of {type.name}’s
          settings here, its Protected days too.
        </p>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close}>
        {entry !== undefined && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-type", typeId: type.id },
                { method: "post" },
              )
            }
          >
            {handBackLabel(policy, entry, above)}
          </Button>
        )}
        {withdraws && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "withdraw-type", typeId: type.id },
                { method: "post" },
              )
            }
          >
            Withdraw in {policy.name}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/**
 * The Carry-over section of a Type's settings, shown while it counts: the
 * most days that carry over, or none, how long they last, only with a cap,
 * and whether a deficit carries over, with a sentence saying what the rule
 * does. A cap above the `allowance` draws a note, never a refusal.
 */
function CarryOverFields({
  initial,
  values,
  errors,
  allowance,
}: {
  initial: CarryOverRule;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  allowance: number;
}) {
  const id = useId();
  const [carries, setCarries] = useState(
    values ? values.carriesOver !== undefined : initial.cap !== null,
  );
  const [cap, setCap] = useState(
    values?.carryOverCap ?? String(initial.cap ?? 5),
  );
  const [expiry, setExpiry] = useState(
    values?.carryOverExpiry ??
      (initial.expiryMonths === null ? "never" : String(initial.expiryMonths)),
  );
  const [deficit, setDeficit] = useState(
    values ? values.deficitCarries !== undefined : initial.deficitCarries,
  );
  const capDays = Number(cap);
  const capShown = cap.trim() !== "" && Number.isFinite(capDays);
  const rule: CarryOverRule = {
    cap: carries && capShown ? capDays : null,
    expiryMonths: carries && expiry !== "never" ? Number(expiry) : null,
    deficitCarries: deficit,
    protectedBy: initial.protectedBy,
  };
  const legend = `${id}-legend`;
  return (
    <fieldset aria-labelledby={legend} className="flex flex-col gap-3">
      <legend id={legend} className="mb-1 text-sm font-medium">
        Carry-over
      </legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="carriesOver"
          className={tickClass}
          checked={carries}
          onChange={(event) => setCarries(event.target.checked)}
        />
        Unused days carry over
      </label>
      {carries && (
        <div className="flex flex-wrap items-start gap-3">
          <FormField
            name="carryOverCap"
            id={`${id}-cap`}
            label="Most days carried over"
            hint="In halves, from 0.5"
            error={errors.carryOverCap}
          >
            {(control) => (
              <Input
                {...control}
                name="carryOverCap"
                type="number"
                min={0.5}
                step={0.5}
                className="w-24"
                value={cap}
                onChange={(event) => setCap(event.target.value)}
              />
            )}
          </FormField>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-expiry`} className="text-sm font-medium">
              Carried days last
            </label>
            <input type="hidden" name="carryOverExpiry" value={expiry} />
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger id={`${id}-expiry`} className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">For good</SelectItem>
                {carryOverExpiryMonths.map((months) => (
                  <SelectItem key={months} value={String(months)}>
                    For {monthsText(months)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.carryOverExpiry && (
              <p className="text-xs font-medium text-destructive">
                {errors.carryOverExpiry}
              </p>
            )}
          </div>
        </div>
      )}
      {carries && capShown && capDays > allowance && (
        <p className="text-xs font-medium text-amber-700">
          More than the Allowance of {daysText(allowance)}: allowed, but is it
          meant?
        </p>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="deficitCarries"
          className={tickClass}
          checked={deficit}
          onChange={(event) => setDeficit(event.target.checked)}
        />
        A deficit carries over too
      </label>
      <p className="text-xs text-muted-foreground">{carryOverExample(rule)}</p>
    </fieldset>
  );
}

/**
 * Sets when `policy`'s Leave year starts: a day and a month. Below the
 * Default, it says what the layer above gives, and one the Policy sets can
 * be left to the layer above again.
 */
export function LeaveYearDialog({
  policy,
  above,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  /** When the layers above start it, and which Policy says so. */
  above: { leaveYear: LeaveYear; from: NamedPolicy } | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const moving =
    "Moving it moves every Leave year’s ends, past ones too: each day of time off counts in the year it now falls in.";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Leave year in ${titleName(policy)}`}
      description={
        above
          ? `${above.from.name} starts it on ${leaveYearText(above.leaveYear)}. ${moving}`
          : moving
      }
    >
      {open && (
        <LeaveYearForm
          // The Default always has one; below it, the layer above's to start from.
          leaveYear={policy.leaveYear ?? above!.leaveYear}
          handBack={
            policy.leaveYear && above ? `Use ${above.from.name}’s` : undefined
          }
          close={close}
        />
      )}
    </FormDialog>
  );
}

function LeaveYearForm({
  leaveYear,
  handBack,
  close,
}: {
  leaveYear: LeaveYear;
  /** What the button that leaves it to the layer above says, if it shows. */
  handBack: string | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [month, setMonth] = useState(String(values?.month ?? leaveYear.month));
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Leave year"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-leave-year" />
      <div className="flex flex-wrap items-start gap-3">
        <FormField
          name="day"
          id={`${id}-day`}
          label="Day"
          hint="1 to 28"
          error={errors.day}
        >
          {(control) => (
            <Input
              {...control}
              name="day"
              type="number"
              min={1}
              max={28}
              className="w-20"
              defaultValue={values?.day ?? leaveYear.day}
            />
          )}
        </FormField>
        <FormField
          name="month"
          id={`${id}-month`}
          label="Month"
          error={errors.month}
        >
          {(control) => (
            <>
              <input type="hidden" name="month" value={month} />
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger {...control} className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthNames.map((name, index) => (
                    <SelectItem key={name} value={String(index + 1)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </FormField>
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-leave-year" },
                { method: "post" },
              )
            }
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/**
 * Sets what `policy` makes its Workers' Holidays: Fixed, or Floating into
 * one of `types`, those that count against an Entitlement in its stack.
 * Below the Default they can be left to the layer above; in the Default,
 * unset is Fixed.
 */
export function HolidaysDialog({
  policy,
  above,
  types,
  typeName,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  /** What the layers above make them, and which Policy says so, if any. */
  above: ResolvedHolidays<NamedPolicy> | undefined;
  /** The Types they may float into. */
  types: Type[];
  typeName: (typeId: string) => string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const switching =
    "Fixed Holidays are days off on their dates. Floating ones are Working days, and as many days as each Worker has Holidays in a Leave year are added to one Type’s Entitlement.";
  const aboveName = above?.from?.name ?? "Default";
  const handBack =
    policy.holidays === null
      ? undefined
      : policy.country === null
        ? "Unset, so Fixed"
        : `Use ${aboveName}’s`;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Holidays in ${titleName(policy)}`}
      description={
        above
          ? `${above.from ? above.from.name : "No Policy above"} makes them ${holidaysText(above.holidays, typeName)}. ${switching}`
          : `Unset, they’re Fixed. ${switching}`
      }
    >
      {open && (
        <HolidaysForm
          kind={policy.holidays?.kind ?? above?.holidays.kind ?? "fixed"}
          typeId={
            policy.holidays?.kind === "floating"
              ? policy.holidays.typeId
              : above?.holidays.kind === "floating"
                ? above.holidays.typeId
                : undefined
          }
          types={types}
          handBack={handBack}
          close={close}
        />
      )}
    </FormDialog>
  );
}

function HolidaysForm({
  kind: initialKind,
  typeId: initialTypeId,
  types,
  handBack,
  close,
}: {
  kind: HolidaysKind;
  typeId: string | undefined;
  types: Type[];
  /** What the button that unsets them says, if it shows. */
  handBack: string | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [kind, setKind] = useState<HolidaysKind>(
    (values?.holidays as HolidaysKind | undefined) ?? initialKind,
  );
  const [typeId, setTypeId] = useState(
    values?.holidaysTypeId ??
      (types.some((type) => type.id === initialTypeId) ? initialTypeId : ""),
  );
  const options = [
    { value: "fixed", label: "Fixed", hint: "Days off on their dates" },
    {
      value: "floating",
      label: "Floating",
      hint: "Working days, added to a Type’s Entitlement to take whenever",
    },
  ] as const;
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Holidays"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-holidays" />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Holidays are</legend>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <input
              type="radio"
              name="holidays"
              value={option.value}
              className={tickClass}
              checked={kind === option.value}
              onChange={() => setKind(option.value)}
            />
            {option.label}
            <span className="text-xs text-muted-foreground">{option.hint}</span>
          </label>
        ))}
        {errors.holidays && (
          <p className="text-xs font-medium text-destructive">
            {errors.holidays}
          </p>
        )}
      </fieldset>
      {kind === "floating" && (
        <FormField
          name="holidaysTypeId"
          id={`${id}-type`}
          label="Type"
          hint={
            types.length === 0
              ? "No Type counts against an Entitlement in this Policy"
              : "One that counts against an Entitlement here"
          }
          error={errors.holidaysTypeId}
        >
          {(control) => (
            <>
              <input type="hidden" name="holidaysTypeId" value={typeId} />
              <Select value={typeId} onValueChange={setTypeId}>
                <SelectTrigger {...control} className="w-60">
                  <SelectValue placeholder="Choose a Type" />
                </SelectTrigger>
                <SelectContent>
                  {types.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </FormField>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-holidays" },
                { method: "post" },
              )
            }
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/**
 * Sets what `policy` makes its Workers' Timesheet (ADR 0075): Off,
 * Optional, or Required from a date, which starts from what it is, else
 * what the layer above says, else `today`, and may be in the future. Below
 * the Default it can be left to the layer above; the Default's is never
 * blank. An Account Policy may raise its Country's, never lower it, which
 * the data refuses.
 */
export function TimesheetDialog({
  policy,
  above,
  today,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  /** What the layers above make it, and which Policy says so, if any. */
  above: ResolvedTimesheet<NamedPolicy> | undefined;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const meaning =
    "Required: each Working day from the date needs a record. Optional: Workers may record. Off: they can’t.";
  const handBack =
    policy.timesheet === null || policy.country === null
      ? undefined
      : `Use ${above?.from?.name ?? "Default"}’s`;
  const fromAbove =
    above?.timesheet.state === "required" ? above.timesheet.from : undefined;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Timesheet in ${titleName(policy)}`}
      description={
        above
          ? `${above.from ? above.from.name : "No Policy above"} makes it ${timesheetText(above.timesheet)}.${
              policy.accountId === null
                ? ""
                : " An Account Policy may raise it, never lower it."
            } ${meaning}`
          : meaning
      }
    >
      {open && (
        <TimesheetForm
          state={policy.timesheet?.state ?? above?.timesheet.state ?? "off"}
          from={
            policy.timesheet?.state === "required"
              ? policy.timesheet.from
              : (fromAbove ?? today)
          }
          handBack={handBack}
          close={close}
        />
      )}
    </FormDialog>
  );
}

function TimesheetForm({
  state: initialState,
  from: initialFrom,
  handBack,
  close,
}: {
  state: TimesheetState;
  from: string;
  /** What the button that leaves it to the layer above says, if it shows. */
  handBack: string | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [state, setState] = useState<TimesheetState>(
    (values?.timesheet as TimesheetState | undefined) ?? initialState,
  );
  const [from, setFrom] = useState(values?.timesheetFrom ?? initialFrom);
  const options = [
    { value: "off", label: "Off", hint: "Workers can’t record" },
    { value: "optional", label: "Optional", hint: "Workers may record" },
    {
      value: "required",
      label: "Required",
      hint: "Each Working day from a date needs a record",
    },
  ] as const;
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Timesheet"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-timesheet" />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Timesheet is</legend>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <input
              type="radio"
              name="timesheet"
              value={option.value}
              className={tickClass}
              checked={state === option.value}
              onChange={() => setState(option.value)}
            />
            {option.label}
            <span className="text-xs text-muted-foreground">{option.hint}</span>
          </label>
        ))}
        {errors.timesheet && (
          <p className="text-xs font-medium text-destructive">
            {errors.timesheet}
          </p>
        )}
      </fieldset>
      {state === "required" && (
        <FormField
          name="timesheetFrom"
          id={`${id}-from`}
          label="Applies from"
          hint="Days before it are never missing. It may be in the future."
          error={errors.timesheetFrom}
        >
          {(control) => (
            <Input
              {...control}
              type="date"
              name="timesheetFrom"
              className="w-44"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          )}
        </FormField>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-timesheet" },
                { method: "post" },
              )
            }
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/**
 * Sets the Types that protect `type`'s unused days in `policy` (ADR 0085),
 * each ticked with how long it keeps them, 1 to 60 months or for good:
 * any of `types` but `type` itself, whether or not it counts. They're part
 * of the Type's whole set of settings, so saving sets all of them in
 * `policy`, copied from the layer above where it sets none, which it says.
 */
export function ProtectedDaysDialog({
  type,
  policy,
  entry,
  above,
  types,
  open,
  onOpenChange,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  /** Every Type, Archived ones included. */
  types: Type[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const settings = entry && entry !== "withdrawn" ? entry : above?.settings;
  const perYear =
    settings &&
    byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (counting) => counting,
    });
  const note =
    above &&
    (entry === undefined
      ? `Saving sets all of ${type.name}’s settings in ${titleName(policy)}, copied from ${above.from.name}: later changes there won’t reach it.`
      : `${type.name} is set in ${titleName(policy)}. To use ${above.from.name}’s Protected days again, hand back all of its settings from its own cell.`);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name}’s Protected days in ${titleName(policy)}`}
      description={`${type.name} a Worker couldn’t take because they were off on one of these is kept beyond the most carried over, counted from the start of the next Leave year.`}
    >
      {open && settings && perYear && (
        <ProtectedDaysForm
          type={type}
          settings={settings}
          protectedBy={perYear.carryOver.protectedBy}
          types={types}
          note={note}
          close={close}
        />
      )}
    </FormDialog>
  );
}

function ProtectedDaysForm({
  type,
  settings,
  protectedBy,
  types,
  note,
  close,
}: {
  type: Type;
  settings: TypeSettings;
  protectedBy: readonly Protector[];
  types: Type[];
  note: string | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [expiries, setExpiries] = useState<Record<string, string>>(() =>
    values
      ? Object.fromEntries(
          Object.entries(sentProtectors(values)).map(([field, value]) => [
            field.slice(protectorField("").length),
            value,
          ]),
        )
      : Object.fromEntries(
          protectedBy.map(({ typeId, expiryMonths }) => [
            typeId,
            expiryMonths === null ? "never" : String(expiryMonths),
          ]),
        ),
  );
  const offered = types.filter(
    (other) =>
      other.id !== type.id && (!other.archived || other.id in expiries),
  );
  // The Type's other settings, sent whole as they are.
  const rest = Object.entries(settingsValues(settings)).filter(
    ([field]) => !field.startsWith(protectorField("")),
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label={`${type.name}’s Protected days`}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="intent" value="set-type" />
      <input type="hidden" name="typeId" value={type.id} />
      {rest.map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-1 overflow-y-auto px-1">
        {offered.map((other) => {
          const expiry = expiries[other.id];
          const ticked = expiry !== undefined;
          return (
            <div
              key={other.id}
              className="flex min-h-9 flex-wrap items-center gap-2 text-sm"
            >
              <label className="flex w-52 items-center gap-2">
                <input
                  type="checkbox"
                  className={tickClass}
                  checked={ticked}
                  onChange={() =>
                    setExpiries(
                      ticked
                        ? Object.fromEntries(
                            Object.entries(expiries).filter(
                              ([typeId]) => typeId !== other.id,
                            ),
                          )
                        : { ...expiries, [other.id]: "12" },
                    )
                  }
                />
                {other.name}
              </label>
              {ticked && (
                <>
                  <input
                    type="hidden"
                    name={protectorField(other.id)}
                    value={expiry}
                  />
                  <Select
                    value={expiry}
                    onValueChange={(value) =>
                      setExpiries({ ...expiries, [other.id]: value })
                    }
                  >
                    <SelectTrigger
                      id={`${id}-${other.id}`}
                      aria-label={`${other.name} keeps them`}
                      className="w-40"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="never">For good</SelectItem>
                      {protectedExpiryMonths.map((months) => (
                        <SelectItem key={months} value={String(months)}>
                          For {monthsText(months)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              )}
            </div>
          );
        })}
      </div>
      {errors.protectedBy && (
        <p className="text-xs font-medium text-destructive">
          {errors.protectedBy}
        </p>
      )}
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}
