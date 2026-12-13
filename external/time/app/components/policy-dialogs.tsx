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
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useFetcher } from "react-router";

import type { Resolved } from "../lib/effective-policy";
import {
  entrySummary,
  familyDefaults,
  familyNames,
  families,
  mostBackdatingDays,
  monthNames,
  leaveYearText,
  type Family,
  type LeaveYear,
  type PolicyEntry,
  type Type,
} from "../lib/policies";
import type { PolicyFormResult } from "../lib/policy-forms";
import type { GridLayer } from "./policy-grid";

/** A native select, styled as the inputs are. */
const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs aria-invalid:border-destructive";
/** A native checkbox or radio, styled for the theme. */
const tickClass = "size-4 accent-primary";

/**
 * A fetcher for one of the Policy page's forms, closing its dialog with
 * `close` once the action says it saved. Its errors and what was typed, if
 * the action refused it, are `invalid`.
 */
function useDialogForm(close: () => void) {
  const fetcher = useFetcher<PolicyFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result;
  useEffect(() => {
    if (saved) close();
  }, [saved, close]);
  const invalid = result && "errors" in result ? result : undefined;
  return {
    fetcher,
    saving: fetcher.state !== "idle",
    errors: invalid?.errors ?? {},
    values: invalid?.values,
  };
}

/** A refusal that belongs to no one field, above the form's buttons. */
function FormError({ children }: { children?: string }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}
    </p>
  ) : null;
}

/** A dialog of one of the Policy page's forms. */
function FormDialog({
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
function Buttons({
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
  const close = () => onOpenChange(false);
  const isDefault = policy.country === null;
  const description = isDefault
    ? entry === undefined
      ? `Not offered yet: it starts from ${familyNames[type.family]}’s settings. Saving offers it to every Worker no other Policy withdraws it from.`
      : "Setting it replaces all of its settings. Applies from now on, to new requests only."
    : `${
        above
          ? `${above.from.name} gives: ${entrySummary(above.settings).toLowerCase()}.`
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
  const [counts, setCounts] = useState(
    values ? values.counts !== undefined : initial.allowance !== null,
  );
  const approval = values ? values.approval !== undefined : initial.approval;
  const days =
    values?.backdatingDays ??
    (typeof initial.backdating === "number" ? String(initial.backdating) : "7");
  const allowance =
    values?.allowance ??
    (initial.allowance === null ? "0" : String(initial.allowance));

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
          <select
            id={`${id}-backdating`}
            name="backdating"
            className={selectClass}
            value={backdating}
            onChange={(event) => setBackdating(event.target.value)}
          >
            <option value="none">Not allowed</option>
            <option value="days">Allowed up to some days</option>
            <option value="unlimited">Allowed, with no limit</option>
          </select>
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
                defaultValue={allowance}
              />
            )}
          </FormField>
        )}
      </div>
      {errors.backdating && (
        <p className="text-xs font-medium text-destructive">
          {errors.backdating}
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
            <select
              {...control}
              name="month"
              className={cn(selectClass, "w-40")}
              defaultValue={values?.month ?? leaveYear.month}
            >
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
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
