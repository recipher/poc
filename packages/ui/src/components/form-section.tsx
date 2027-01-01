import type { ReactNode } from "react";

/**
 * A titled group of related `FormField`s in a long form, set in two columns where
 * there's room. A form of a few fields needs none. Its title names the group for
 * screen readers, so it isn't a heading: on a page that only shows, use one.
 */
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
