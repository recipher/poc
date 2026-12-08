import type { ReactNode } from "react";

/** A titled group of a form's fields, two to a row on wider screens. */
export function FormSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium text-muted-foreground">
        {title}
      </legend>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        {children}
      </div>
    </fieldset>
  );
}
