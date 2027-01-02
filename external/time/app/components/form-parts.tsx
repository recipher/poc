import { Alert, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { DialogFooter } from "@poc/ui/components/dialog";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useEffect, useRef } from "react";

import { useInPage } from "./policy-dialogs/page-form";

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
