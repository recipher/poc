import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState } from "react";

import type { ResolvedHolidays } from "../../lib/effective-policy";
import {
  holidaysText,
  type Holidays,
  type HolidaysKind,
  type Type,
} from "../../lib/policies";
import {
  tickClass,
  useDialogForm,
  type FormCheck,
} from "../../lib/dialog-form";
import { FieldError, Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";
import { usePageForm } from "./page-form";
import { atStart, inText } from "../../lib/place-names";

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
  check,
}: {
  policy: NamedPolicy;
  /** What the layers above make them, and which Policy says so, if any. */
  above: ResolvedHolidays<NamedPolicy> | undefined;
  /** The Types they may float into. */
  types: Type[];
  typeName: (typeId: string) => string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<Holidays>;
}) {
  const close = () => onOpenChange(false);
  const switching =
    "Fixed Holidays are days off on their dates. Floating ones are Working days, and as many days as each Worker has Holidays in a Leave year are added to one Type’s Entitlement.";
  const aboveName = above?.from?.name ?? "Default";
  const handBack =
    check || policy.holidays === null
      ? undefined
      : policy.country === null
        ? "Unset, so Fixed"
        : `Use ${aboveName}`;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Holidays in ${titleName(policy)}`}
      description={
        above
          ? `${above.from ? atStart(inText(above.from.name)) : "No Policy above"} makes them ${holidaysText(above.holidays, typeName)}. ${switching}`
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
          check={check}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `HolidaysDialog`, or, with `check`, checking its fields. */
function HolidaysForm({
  kind: initialKind,
  typeId: initialTypeId,
  types,
  handBack,
  close,
  check,
}: {
  kind: HolidaysKind;
  typeId: string | undefined;
  types: Type[];
  /** What the button that unsets them says, if it shows. */
  handBack: string | undefined;
  close: () => void;
  check?: FormCheck<Holidays>;
}) {
  const id = useId();
  const { fetcher, saving, invalid, errors, values } = useDialogForm(
    close,
    check,
  );
  const { form } = usePageForm({ saving, invalid });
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
      ref={form}
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      action={check?.action}
      aria-label="Holidays"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-holidays" : "set-holidays"}
      />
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
        {errors.holidays && <FieldError>{errors.holidays}</FieldError>}
      </fieldset>
      {kind === "floating" && (
        <FormField
          name="holidaysTypeId"
          id={`${id}-type`}
          label="Type"
          hint={
            types.length === 0
              ? "No Type counts per Leave year in this Policy"
              : "One that counts per Leave year here"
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
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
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
