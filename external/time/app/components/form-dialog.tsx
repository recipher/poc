import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useContext, useEffect, useRef } from "react";

import { WarningNote } from "./form-parts";
import { NotReachedContext } from "./not-reached-context";
import { useInPage } from "./policy-dialogs/page-form";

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
