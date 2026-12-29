import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState } from "react";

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
import { tickClass, useDialogForm } from "../../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import { sentProtectors, titleName, type NamedPolicy } from "./dialog-values";
import { inText, possessive } from "../../lib/place-names";

/**
 * Sets the Types that protect `type`'s unused days in `policy` (ADR 0085),
 * each ticked with how long it keeps them, 1 to 60 months or for good:
 * any of `types` but `type` itself, whether or not it counts. Where `policy`
 * sets none of the Type's settings, saving copies the rest from the layer
 * above, which it says.
 */
export function ProtectedDaysDialog({
  type,
  policy,
  entry,
  above,
  types,
  open,
  onOpenChange,
  notReached,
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
  /** The Accounts, by name, whose Workers a Region Policy won't reach for it. */
  notReached?: readonly string[];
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
      notReached={notReached}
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
  note,
  close,
}: {
  type: Type;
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
      <input type="hidden" name="part" value="protectedDays" />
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
