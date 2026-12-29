import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import type { FieldControl } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useContext } from "react";

import { amountText } from "../../lib/policies";
import type { Typed } from "./dialog-values";
import { NotReachedContext } from "./not-reached-context";
import { inText } from "../../lib/place-names";
import { heldInMinutes, partsOfOne, type Unit } from "../../lib/unit-facts";

export function FormError({ children }: { children?: string }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}
    </p>
  ) : null;
}

export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  wide = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Scrolls when taller than the screen, as an Adjustment's is with a
          line for each Protected part of a Carry-over. */}
      <DialogContent
        className={cn(
          "max-h-[90vh] overflow-y-auto sm:max-w-lg",
          wide && "md:max-w-3xl",
        )}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && (
            <DialogDescription className="text-[13px]">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        <TypeNotReachedNote accounts={useContext(NotReachedContext)} />
        {children}
      </DialogContent>
    </Dialog>
  );
}

export const LessThanNote = ({
  name,
  less,
}: {
  name: string;
  less: readonly string[];
}) =>
  less.length > 0 && (
    <p className="text-xs font-medium text-amber-700">
      Less than {inText(name)} gives: {less.join("; ")}. Allowed, but is it
      meant?
    </p>
  );

/**
 * The foot of a form taller than the screen, its buttons and what they'd do,
 * kept in view: down to the dialog's edge, past its padding, over what
 * scrolls under it.
 */
export const StickyFoot = ({ children }: { children: ReactNode }) => (
  <div className="sticky -bottom-6 z-10 -mb-6 flex flex-col gap-4 bg-popover pt-3 pb-6">
    {children}
  </div>
);

export function Buttons({
  saving,
  waiting = false,
  label = "Save",
  onCancel,
  children,
}: {
  saving: boolean;
  waiting?: boolean;
  label?: string;
  onCancel: () => void;
  children?: ReactNode;
}) {
  return (
    <DialogFooter className="sm:justify-between">
      <div className="flex flex-wrap gap-2">{children}</div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || waiting}>
          {label}
        </Button>
      </div>
    </DialogFooter>
  );
}

export function AmountInput({
  control,
  name,
  label,
  unit,
  typed,
  onChange,
}: {
  control?: Partial<FieldControl>;
  name: string;
  label: string;
  unit: Unit;
  typed: Typed;
  onChange: (typed: Typed) => void;
}) {
  if (!heldInMinutes(unit)) {
    return (
      <Input
        {...control}
        name={name}
        type="number"
        {...(!control?.id && { "aria-label": label })}
        min={0}
        step={1 / partsOfOne(unit)}
        className="w-24"
        value={typed.value}
        onChange={(event) => onChange({ ...typed, value: event.target.value })}
      />
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Input
        {...control}
        name={name}
        type="number"
        aria-label={`${label}, hours`}
        min={0}
        className="w-20"
        value={typed.value}
        onChange={(event) => onChange({ ...typed, value: event.target.value })}
      />
      <span className="text-sm text-muted-foreground">h</span>
      <Input
        name={`${name}Minutes`}
        type="number"
        aria-label={`${label}, minutes`}
        aria-invalid={control?.["aria-invalid"]}
        min={0}
        max={59}
        className="w-16"
        value={typed.minutes}
        onChange={(event) =>
          onChange({ ...typed, minutes: event.target.value })
        }
      />
      <span className="text-sm text-muted-foreground">m</span>
    </span>
  );
}

export function Suggestion({
  unit,
  suggestion,
  onUse,
  withNote = true,
}: {
  unit: Unit;
  suggestion: { amount: number; note: string };
  onUse: (amount: number) => void;
  withNote?: boolean;
}) {
  return (
    <button
      type="button"
      className="self-start text-left text-xs underline"
      onClick={() => onUse(suggestion.amount)}
    >
      Use {amountText(suggestion.amount, unit)}
      {withNote && ` (${suggestion.note})`}
    </button>
  );
}

export const HiddenFields = ({ fields }: { fields: Record<string, string> }) =>
  Object.entries(fields).map(([field, value]) => (
    <input key={field} type="hidden" name={field} value={value} />
  ));

export function AmberNote({
  label,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="note"
      aria-label={label}
      className={cn(
        "rounded-md border border-amber-300 bg-amber-50 p-3 text-xs dark:bg-amber-950/30",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function TypeNotReachedNote({
  accounts,
}: {
  accounts: readonly string[];
}) {
  if (accounts.length === 0) return null;
  return (
    <AmberNote label="Accounts it won’t reach">
      Setting it here won’t reach the Workers of {accounts.join(", ")}:{" "}
      {accounts.length === 1 ? "its own Policy sets" : "their own Policies set"}{" "}
      this Type for the whole Country.
    </AmberNote>
  );
}
