import { Checkbox } from "@poc/ui/components/checkbox";
import { Label } from "@poc/ui/components/label";
import { cn } from "@poc/ui/lib/utils";
import { type ComponentProps, type ReactNode, useId } from "react";

/**
 * A yes or no in a form: a checkbox, its label beside it and, under it, a `hint`,
 * read after the name. Ticked, it submits `on` under its `name`. Pass `onTick` to
 * keep it yourself, with `checked`. `className` styles the label.
 */
export function Tick({
  children,
  hint,
  className,
  onTick,
  ...checkbox
}: Omit<
  ComponentProps<typeof Checkbox>,
  "asChild" | "children" | "onCheckedChange"
> & {
  children: ReactNode;
  hint?: ReactNode;
  onTick?: (ticked: boolean) => void;
}) {
  const id = useId();
  const label = (
    // `relative` holds the hidden input that Radix submits.
    <Label className={cn("relative leading-normal font-normal", className)}>
      <Checkbox
        aria-describedby={hint ? `${id}-hint` : undefined}
        onCheckedChange={(checked) => onTick?.(checked === true)}
        {...checkbox}
      />
      {children}
    </Label>
  );
  return hint ? (
    <div className="flex flex-col gap-1">
      {label}
      <p id={`${id}-hint`} className="pl-6 text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  ) : (
    label
  );
}
