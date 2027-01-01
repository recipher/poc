import { Alert, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import type { FieldControl, GroupControl } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { Label } from "@poc/ui/components/label";
import { type ReactNode, useContext, useEffect, useRef } from "react";

import { amountText } from "../../lib/policies";
import type { Typed } from "./dialog-values";
import { NotReachedContext } from "./not-reached-context";
import { useInPage } from "./page-form";
import { inText } from "../../lib/place-names";
import { heldInMinutes, partsOfOne, type Unit } from "../../lib/unit-facts";

/** What a form's `useInlineChecks` gives the `FormField` of each of its fields. */
export type FieldOf = (name: string) => {
  name: string;
  id: string;
  error: string | undefined;
};

/**
 * What's wrong that isn't about one field, over a form's buttons. Given the `id` of
 * one that its `useInlineChecks` says, it's gone to as the field would be.
 */
export function FormError({
  id,
  children,
}: {
  id?: string;
  children?: string | undefined;
}) {
  return children ? (
    <Alert tone="critical" data-refusal id={id} tabIndex={-1}>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  ) : null;
}

/** Takes focus as it shows, as what it's the title of has replaced what was pressed. */
function PageTitle({ children }: { children: string }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.hasFocus()) title.current?.focus();
  }, []);
  return (
    <h4
      ref={title}
      tabIndex={-1}
      className="w-fit scroll-mt-24 rounded-sm font-medium outline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-ring"
    >
      {children}
    </h4>
  );
}

/**
 * A dialog of one of the Policy page's forms; or, in a page that shows it
 * itself (`PageFormContext`), the form alone, under `pageTitle`, if any, as
 * the page has its own heading.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  pageTitle,
  description,
  wide = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  pageTitle?: string | undefined;
  description?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const accounts = useContext(NotReachedContext);
  if (useInPage()) {
    return (
      <div className="flex min-w-0 flex-col gap-4 text-sm">
        {pageTitle && <PageTitle key={pageTitle}>{pageTitle}</PageTitle>}
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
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
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <TypeNotReachedNote accounts={accounts} />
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
    <p className="text-xs font-medium text-warning-text">
      Less than {inText(name)} gives: {less.join("; ")}. Allowed, but is it
      meant?
    </p>
  );

/**
 * The foot of a form taller than the screen, its buttons and what they'd do,
 * kept in view: down to the dialog's edge, past its padding, over what
 * scrolls under it. In a page, whose own foot has the buttons, it isn't.
 */
export function StickyFoot({ children }: { children: ReactNode }) {
  const inPage = useInPage();
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = foot.current;
    const dialog = element?.closest<HTMLElement>("[role=dialog]");
    if (!element || !dialog || inPage) return;
    // What takes focus scrolls clear of it, however tall its notes make it.
    const observer = new ResizeObserver(() => {
      dialog.style.scrollPaddingBottom = `${element.offsetHeight}px`;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [inPage]);
  return (
    <div
      ref={foot}
      className={cn(
        "flex flex-col gap-4",
        !inPage && "sticky -bottom-6 z-10 -mb-6 bg-popover pt-3 pb-6",
      )}
    >
      {children}
    </div>
  );
}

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
  if (useInPage()) {
    return <div className="flex flex-wrap gap-2 empty:hidden">{children}</div>;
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

/** An amount in `unit`. `inGroup` where its field's label is a group's, so it says its own. */
export function AmountInput({
  control,
  inGroup = false,
  name,
  label,
  unit,
  typed,
  onChange,
}: {
  control?: Partial<FieldControl>;
  inGroup?: boolean;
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
        {...((inGroup || !control?.id) && { "aria-label": label })}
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
        aria-describedby={control?.["aria-describedby"]}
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
 * The inputs of one `FormField` given `group`, each named above it: whole
 * numbers that make one setting between them, such as its hours and minutes.
 */
export function NumberInputs({
  control: { id, "aria-labelledby": labelledBy, ...control },
  inputs,
  values,
}: {
  control: GroupControl;
  inputs: readonly {
    name: string;
    label: string;
    max: number;
    value: number | "";
  }[];
  /** What was typed, where the action refused it. */
  values: Record<string, string> | undefined;
}) {
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className="flex items-start gap-3"
    >
      {inputs.map(({ name, label, max, value }, index) => {
        const inputId = index === 0 ? id : `${id}-${name}`;
        return (
          <div key={name} className="flex flex-col gap-1.5">
            <Label htmlFor={inputId} className="font-normal">
              {label}
            </Label>
            <Input
              {...control}
              id={inputId}
              name={name}
              type="number"
              min={0}
              max={max}
              className="w-20"
              defaultValue={values?.[name] ?? value}
            />
          </div>
        );
      })}
    </div>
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

/** A warning that's there as the page or dialog opens, or as it's filled in. */
export const WarningNote = ({
  label,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) => (
  <Alert tone="warning" role="note" aria-label={label} className={className}>
    <AlertDescription className="[&_p:not(:last-child)]:mb-1">
      {children}
    </AlertDescription>
  </Alert>
);

export function TypeNotReachedNote({
  accounts,
}: {
  accounts: readonly string[];
}) {
  if (accounts.length === 0) return null;
  return (
    <WarningNote label="Accounts it won’t reach">
      Setting it here won’t reach the Workers of {accounts.join(", ")}:{" "}
      {accounts.length === 1 ? "its own Policy sets" : "their own Policies set"}{" "}
      this Type for the whole Country.
    </WarningNote>
  );
}
