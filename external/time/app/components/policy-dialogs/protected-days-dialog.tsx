import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useState } from "react";

import type { Resolved } from "../../lib/effective-policy";
import {
  byCounting,
  protectedExpiryMonths,
  protectorField,
  type PolicyEntry,
  type Protector,
  type Type,
} from "../../lib/policies";
import { monthsText } from "../../lib/days";
import { useDialogForm } from "../../lib/dialog-form";
import { checkPart } from "../../lib/policy-checks";
import { type Standing, partFields } from "../../lib/type-settings/parts";
import { Buttons, FormDialog, FormError, HiddenFields } from "./dialog-parts";
import {
  type NamedPolicy,
  sentProtectors,
  standingOf,
  titleName,
} from "./dialog-values";
import { Tick } from "./tick";
import { inText, possessive } from "../../lib/place-names";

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
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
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
      rolling: () => undefined,
      occasion: () => undefined,
      arrival: () => undefined,
    });
  const note =
    above &&
    (entry === undefined
      ? `Saving sets all of ${type.name}’s settings in ${titleName(policy)}, copied from ${inText(above.from.name)}: later changes there won’t reach it.`
      : `${type.name} is set in ${titleName(policy)}. To use ${possessive(above.from.name)} Protected days again, hand back all of its settings from its own cell.`);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name}’s Protected days in ${titleName(policy)}`}
      description={`${type.name} a Worker couldn’t take because they were off on one of these is kept beyond the most carried over, counted from the start of the next Leave year.`}
    >
      {open && perYear && (
        <ProtectedDaysForm
          type={type}
          protectedBy={perYear.carryOver.protectedBy}
          types={types}
          standing={standingOf(entry, above)}
          note={note}
          close={close}
        />
      )}
    </FormDialog>
  );
}

function ProtectedDaysForm({
  type,
  protectedBy,
  types,
  standing,
  note,
  close,
}: {
  type: Type;
  protectedBy: readonly Protector[];
  types: Type[];
  standing: Standing;
  note: string | undefined;
  close: () => void;
}) {
  const { fetcher, saving, server, errors, values } = useDialogForm(close);
  const sends = partFields("protectedDays");
  const checks = useInlineChecks({
    fields: ["protectedBy"],
    idPrefix: "protected-days",
    check: (sent) =>
      checkPart(type.id, "protectedDays", { ...sends, ...sent }, standing),
    server,
  });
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
  return (
    <fetcher.Form
      method="post"
      {...checks.form}
      aria-label={`${type.name}’s Protected days`}
      className="flex flex-col gap-2"
    >
      <HiddenFields
        fields={{
          ...sends,
          intent: "set-type",
          typeId: type.id,
          name: type.name,
        }}
      />
      <FormField
        {...checks.field("protectedBy")}
        group
        label="Kept while off on"
      >
        {(control) => (
          <div
            role="group"
            id={control.id}
            tabIndex={-1}
            aria-labelledby={control["aria-labelledby"]}
            aria-describedby={control["aria-describedby"]}
            className="relative -mx-1 flex max-h-[60vh] flex-col gap-1 overflow-y-auto px-1"
          >
            {offered.map((other) => {
              const expiry = expiries[other.id];
              const ticked = expiry !== undefined;
              return (
                <div
                  key={other.id}
                  className="flex min-h-9 flex-wrap items-center gap-2 text-sm"
                >
                  <Tick
                    className="w-52"
                    checked={ticked}
                    onTick={() =>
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
                  >
                    {other.name}
                  </Tick>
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
        )}
      </FormField>
      {note && <p className="text-xs font-medium text-warning-text">{note}</p>}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}
