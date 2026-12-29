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
import { createContext, type ReactNode, useContext } from "react";

import { amountText } from "../../lib/policies";
import type { Typed } from "./dialog-values";
import { NotReachedContext } from "./not-reached-context";
import { inText } from "../../lib/place-names";
import { heldInMinutes, partsOfOne, type Unit } from "../../lib/unit-facts";

/** A refusal that belongs to no one field, above the form's buttons. */
export function FormError({ children }: { children?: string }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}
    </p>
  ) : null;
}

/** PROTOTYPE: whether the setting forms show in the page, not in a dialog, and whose buttons send them: their `own`, or the `page`'s. */
// eslint-disable-next-line react-refresh/only-export-components -- PROTOTYPE
export const InlineFormsContext = createContext<false | "own" | "page">(false);

/** A dialog of one of the Policy page's forms. */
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
  /** Whether it has two columns, where the screen has room for them. */
  wide?: boolean;
  children: ReactNode;
}) {
  const accounts = useContext(NotReachedContext);
  // PROTOTYPE: in the page, with no scrolling part of its own.
  if (useContext(InlineFormsContext)) {
    if (!open) return null;
    return (
      <div className="flex min-w-0 flex-col gap-4 [&_.overflow-y-auto]:max-h-none [&_.overflow-y-auto]:overflow-visible">
        {description && (
          <p className="text-[13px] text-muted-foreground">{description}</p>
        )}
        <TypeNotReachedNote accounts={accounts} />
        {children}
      </div>
    );
  }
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
        <TypeNotReachedNote accounts={accounts} />
        {children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Where a Policy gives less than the layer above, `name`, how, in phrases:
 * a note, never a refusal. Nothing where it doesn't.
 */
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
export const StickyFoot = ({ children }: { children: ReactNode }) => {
  const inline = useContext(InlineFormsContext);
  return (
    <div
      className={
        inline === "page"
          ? "flex flex-col gap-4"
          : inline
            ? "sticky bottom-0 z-10 flex flex-col gap-4 border-t bg-background py-3"
            : "sticky -bottom-6 z-10 -mb-6 flex flex-col gap-4 bg-popover pt-3 pb-6"
      }
    >
      {children}
    </div>
  );
};

/** Save and Cancel, at the foot of a dialog's form. */
export function Buttons({
  saving,
  waiting = false,
  label = "Save",
  onCancel,
  children,
}: {
  saving: boolean;
  /** Whether it can't be saved yet, while something to be read first loads. */
  waiting?: boolean;
  label?: string;
  onCancel: () => void;
  children?: ReactNode;
}) {
  // PROTOTYPE: the page's bar sends the form, and reads this to know how it is.
  if (useContext(InlineFormsContext) === "page") {
    return (
      <div
        data-form-state={
          saving || waiting ? "busy" : label.startsWith("Next") ? "lists" : ""
        }
        className="flex flex-wrap gap-2 empty:hidden"
      >
        {children}
      </div>
    );
  }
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

/**
 * An amount typed in `unit`, named `name`: in hours, whole hours in it and
 * the minutes in `<name>Minutes`, each its own box; else one box, whole
 * weeks or calendar days, or days in halves.
 */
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

/**
 * The one-click suggestion of an amount converted from the layer above's:
 * "Use 187h 30m (25 days × 7h 30m)", or without its working, "Use 37h 30m".
 */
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

/** A form's `fields` that nobody edits. */
export const HiddenFields = ({ fields }: { fields: Record<string, string> }) =>
  Object.entries(fields).map(([field, value]) => (
    <input key={field} type="hidden" name={field} value={value} />
  ));

/** What a dialog warns of before it's saved, in amber: a note, named by `label` where it's one of several. */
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

/**
 * Says of one Type, as a Region Policy comes to set it, that it won't reach
 * the Workers of `accounts`, by name, whose own Policies set it. Nothing
 * without any.
 */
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
