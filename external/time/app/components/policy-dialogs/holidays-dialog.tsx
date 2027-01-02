import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useState } from "react";

import type { ResolvedHolidays } from "../../lib/effective-policy";
import {
  holidaysFields,
  holidaysText,
  type Holidays,
  type HolidaysKind,
  type Type,
} from "../../lib/policies";
import { useDialogForm, type FormCheck } from "../../lib/dialog-form";
import { checkHolidays } from "../../lib/policy-checks";
import { Buttons, FormError } from "../form-parts";
import { FormDialog } from "../form-dialog";
import { titleName, type NamedPolicy } from "./dialog-values";
import { usePageForm } from "./page-form";
import { atStart, inText } from "../../lib/place-names";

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
  above: ResolvedHolidays<NamedPolicy> | undefined;
  types: Type[];
  typeName: (typeId: string) => string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
  const { fetcher, saving, invalid, server, errors, values } = useDialogForm(
    close,
    check,
  );
  const checks = useInlineChecks({
    fields: holidaysFields,
    idPrefix: "holidays",
    check: checkHolidays,
    server,
  });
  const { form } = usePageForm({ saving, invalid, toFix: checks.toFix });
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
      {...checks.form}
      action={check?.action}
      aria-label="Holidays"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-holidays" : "set-holidays"}
      />
      <FormField {...checks.field("holidays")} group label="Holidays are">
        {(control) => (
          <RadioGroup
            {...control}
            name="holidays"
            required
            value={kind}
            onValueChange={(next) => setKind(next as HolidaysKind)}
          >
            {options.map(({ value, label, hint }) => (
              <RadioGroupItem key={value} value={value} hint={hint}>
                {label}
              </RadioGroupItem>
            ))}
          </RadioGroup>
        )}
      </FormField>
      {kind === "floating" && (
        <FormField
          {...checks.field("holidaysTypeId")}
          label="Type"
          hint={
            types.length === 0
              ? "No Type counts per Leave year in this Policy"
              : "One that counts per Leave year here"
          }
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
