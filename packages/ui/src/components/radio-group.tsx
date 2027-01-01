import { type ComponentProps, type ReactNode, useId } from "react";

import { cn } from "cn";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

type GroupName = { "aria-label": string } | { "aria-labelledby": string };

/**
 * A choice of one from a few options, all in view. Arrow keys move the choice.
 *
 * In a form, draw it in a `FormField` with `group`, which names it and ties
 * the hint or error to it. It submits the chosen option's `value` under `name`,
 * and nothing until one is chosen:
 *
 *     <FormField {...field("kind")} group label="Kind">
 *       {(control) => (
 *         <RadioGroup {...control} name="kind" required>
 *           <RadioGroupItem value="days">Days</RadioGroupItem>
 *           <RadioGroupItem value="months" hint="From the first">
 *             Months
 *           </RadioGroupItem>
 *         </RadioGroup>
 *       )}
 *     </FormField>
 *
 * Elsewhere, name it with `aria-label` or `aria-labelledby`. Pass
 * `defaultValue` to let it keep the choice, or `value` and `onValueChange` to
 * keep it yourself, with `null` for none. `className="flex-row flex-wrap"` sets short
 * options side by side.
 *
 * Pick a `Select` instead when there are more than about five options, when the
 * list grows with the data, or when space is tight; a `Combobox` when it needs
 * searching; and a `Checkbox` for a yes or no.
 */
export function RadioGroup({
  className,
  ...props
}: ComponentProps<typeof RadioGroupPrimitive.Root> & GroupName) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn(
        "group/radio-group flex flex-col gap-x-6 gap-y-3 py-1",
        className,
      )}
      {...props}
    />
  );
}

/**
 * One option of a `RadioGroup`. Its children are its label, and `hint` a line
 * beneath, read after the name. Both choose it when clicked, so keep links and
 * other controls out of them. `className` styles the whole row.
 */
export function RadioGroupItem({
  className,
  children,
  hint,
  ...props
}: Omit<ComponentProps<typeof RadioGroupPrimitive.Item>, "asChild"> & {
  children: ReactNode;
  hint?: ReactNode;
}) {
  const id = useId();
  return (
    <label
      data-slot="radio-group-item"
      className={cn(
        // `relative` holds the hidden input that Radix submits.
        "group/radio-group-item relative flex items-start gap-2 text-sm has-disabled:cursor-not-allowed",
        className,
      )}
    >
      <RadioGroupPrimitive.Item
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input shadow-xs transition-shadow outline-none group-aria-invalid/radio-group:border-critical-mark focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:bg-input/30 dark:data-[state=checked]:bg-primary"
        {...props}
      >
        <RadioGroupPrimitive.Indicator className="size-2 rounded-full bg-current" />
      </RadioGroupPrimitive.Item>
      <span className="min-w-0">
        <span
          id={`${id}-label`}
          className="group-has-disabled/radio-group-item:opacity-50"
        >
          {children}
        </span>
        {/* Not dimmed: it can say why the option is disabled. */}
        {hint && (
          <span
            id={`${id}-hint`}
            className="block text-xs text-muted-foreground"
          >
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}
