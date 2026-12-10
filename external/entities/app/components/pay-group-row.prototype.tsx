/* eslint-disable react-refresh/only-export-components -- PROTOTYPE */
/**
 * PROTOTYPE, throwaway: four variants of a Pay group row's actions on a
 * Legal Entity's Pay groups tab, switchable with `?variant=A|B|C|D` and the
 * floating bar (or ← →). Question: what should Edit / Archive / Restore
 * look like instead of a pair of full outline buttons on every row?
 *
 * A  Current          outline Edit + Archive buttons, always shown
 * B  Hover toolbar    small ghost icon buttons, revealed on row hover/focus
 * C  Overflow menu    one ⋯ button per row, Edit / Archive in a menu
 * D  Row is the link  the whole row opens Edit; Archive a quiet hover link
 *
 * Archive and Restore post to the tab's real action (local dev DB).
 */
import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  PencilIcon,
} from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactNode } from "react";
import { Form, Link, useSubmit, type To } from "react-router";

import type { PayGroup } from "../lib/pay-groups";
import { ArchivePayGroup } from "./archive-pay-group";

export const payGroupRowVariants = {
  A: "Current",
  B: "Hover toolbar",
  C: "Overflow menu",
  D: "Row is the link",
} as const;
export type PayGroupRowVariant = keyof typeof payGroupRowVariants;

type RowProps = {
  id: string;
  payGroup: PayGroup;
  /** The name and its details, as the tab renders them. */
  details: ReactNode;
  editTo: To;
  /** The Legal Entity's last open Pay group, which can't be Archived. */
  last: boolean;
  legalEntityArchived: boolean;
};

const lastWhy = "A legal entity needs at least one pay group";

export function PayGroupRow({
  variant,
  ...props
}: RowProps & { variant: PayGroupRowVariant }) {
  switch (variant) {
    case "B":
      return <HoverToolbarRow {...props} />;
    case "C":
      return <OverflowMenuRow {...props} />;
    case "D":
      return <RowIsLinkRow {...props} />;
    default:
      return <CurrentRow {...props} />;
  }
}

/* ---------- shared bits ---------- */

function ArchiveDialog({
  payGroup,
  open,
  onOpenChange,
}: {
  payGroup: PayGroup;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Archive {payGroup.name}?</DialogTitle>
          <DialogDescription>
            It stays on the Pay groups tab, marked Archived. You can restore it
            there.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => onOpenChange(false)}>
          <input type="hidden" name="payGroupId" value={payGroup.id} />
          <input type="hidden" name="payGroupName" value={payGroup.name} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" name="intent" value="archive">
              Archive
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function useRestore(payGroup: PayGroup) {
  const submit = useSubmit();
  return () =>
    void submit(
      {
        intent: "restore",
        payGroupId: payGroup.id,
        payGroupName: payGroup.name,
      },
      { method: "post" },
    );
}

function Tip({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

/* ---------- A: Current ---------- */

function CurrentRow({
  id,
  payGroup,
  details,
  editTo,
  last,
  legalEntityArchived,
}: RowProps) {
  const restore = useRestore(payGroup);
  return (
    <li id={id} className="flex items-center justify-between gap-3 py-3">
      {details}
      <span className="flex shrink-0 items-center gap-2">
        {payGroup.archived && <ArchivedBadge />}
        {!legalEntityArchived && (
          <Button variant="outline" size="sm" asChild>
            <Link to={editTo} aria-label={`Edit ${payGroup.name}`}>
              <PencilIcon aria-hidden className="size-4" />
              Edit
            </Link>
          </Button>
        )}
        {!legalEntityArchived &&
          (payGroup.archived ? (
            <Button variant="outline" size="sm" onClick={restore}>
              <ArrowUturnLeftIcon aria-hidden className="size-4" />
              Restore
            </Button>
          ) : (
            <ArchivePayGroup payGroup={payGroup} last={last} />
          ))}
      </span>
    </li>
  );
}

/* ---------- B: Hover toolbar ---------- */

function HoverToolbarRow({
  id,
  payGroup,
  details,
  editTo,
  last,
  legalEntityArchived,
}: RowProps) {
  const [archiving, setArchiving] = useState(false);
  const restore = useRestore(payGroup);
  return (
    <li
      id={id}
      className="group/row -mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-3 hover:bg-muted/40"
    >
      {details}
      <span className="flex shrink-0 items-center gap-1">
        {payGroup.archived && <ArchivedBadge />}
        {!legalEntityArchived && (
          <TooltipProvider>
            <span
              className={cn(
                "flex items-center gap-0.5 transition-opacity",
                "opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100",
                "[@media(hover:none)]:opacity-100",
              )}
            >
              <Tip tip="Edit">
                <Button variant="ghost" size="icon-sm" asChild>
                  <Link to={editTo} aria-label={`Edit ${payGroup.name}`}>
                    <PencilIcon aria-hidden className="size-4" />
                  </Link>
                </Button>
              </Tip>
              {payGroup.archived ? (
                <Tip tip="Restore">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Restore ${payGroup.name}`}
                    onClick={restore}
                  >
                    <ArrowUturnLeftIcon aria-hidden className="size-4" />
                  </Button>
                </Tip>
              ) : (
                <Tip tip={last ? lastWhy : "Archive"}>
                  <span tabIndex={last ? 0 : -1} className="inline-flex">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Archive ${payGroup.name}`}
                      disabled={last}
                      onClick={() => setArchiving(true)}
                    >
                      <ArchiveBoxIcon aria-hidden className="size-4" />
                    </Button>
                  </span>
                </Tip>
              )}
            </span>
          </TooltipProvider>
        )}
      </span>
      <ArchiveDialog
        payGroup={payGroup}
        open={archiving}
        onOpenChange={setArchiving}
      />
    </li>
  );
}

/* ---------- C: Overflow menu ---------- */

function OverflowMenuRow({
  id,
  payGroup,
  details,
  editTo,
  last,
  legalEntityArchived,
}: RowProps) {
  const [archiving, setArchiving] = useState(false);
  const restore = useRestore(payGroup);
  return (
    <li id={id} className="flex items-start justify-between gap-3 py-3">
      {details}
      <span className="flex shrink-0 items-center gap-1">
        {payGroup.archived && <ArchivedBadge />}
        {!legalEntityArchived && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${payGroup.name}`}
                className="text-muted-foreground"
              >
                <EllipsisHorizontalIcon aria-hidden className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuItem asChild>
                <Link to={editTo}>
                  <PencilIcon aria-hidden className="size-4" />
                  Edit
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {payGroup.archived ? (
                <DropdownMenuItem onSelect={restore}>
                  <ArrowUturnLeftIcon aria-hidden className="size-4" />
                  Restore
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  variant="destructive"
                  disabled={last}
                  onSelect={() => setArchiving(true)}
                  className="items-start"
                >
                  <ArchiveBoxIcon aria-hidden className="mt-0.5 size-4" />
                  <span className="flex flex-col">
                    Archive…
                    {last && (
                      <span className="text-xs text-muted-foreground">
                        {lastWhy}
                      </span>
                    )}
                  </span>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </span>
      <ArchiveDialog
        payGroup={payGroup}
        open={archiving}
        onOpenChange={setArchiving}
      />
    </li>
  );
}

/* ---------- D: Row is the link ---------- */

function RowIsLinkRow({
  id,
  payGroup,
  details,
  editTo,
  last,
  legalEntityArchived,
}: RowProps) {
  const [archiving, setArchiving] = useState(false);
  const restore = useRestore(payGroup);
  return (
    <li
      id={id}
      className={cn(
        "group/row relative -mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-3",
        !legalEntityArchived && "hover:bg-muted/50",
      )}
    >
      {!legalEntityArchived && (
        <Link
          to={editTo}
          aria-label={`Edit ${payGroup.name}`}
          className="absolute inset-0 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      )}
      {/* Details sit under the row's link, but their own links stay clickable. */}
      <span className="pointer-events-none relative min-w-0 [&_a]:pointer-events-auto">
        {details}
      </span>
      <span className="relative flex shrink-0 items-center gap-2">
        {payGroup.archived && <ArchivedBadge />}
        {!legalEntityArchived && (
          <>
            {payGroup.archived ? (
              <button
                type="button"
                onClick={restore}
                className="text-xs text-muted-foreground underline-offset-4 opacity-0 group-hover/row:opacity-100 hover:text-foreground hover:underline focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
              >
                Restore
              </button>
            ) : last ? (
              <TooltipProvider>
                <Tip tip={lastWhy}>
                  <span
                    tabIndex={0}
                    className="cursor-not-allowed text-xs text-muted-foreground/50 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    Archive
                  </span>
                </Tip>
              </TooltipProvider>
            ) : (
              <button
                type="button"
                onClick={() => setArchiving(true)}
                className="text-xs text-muted-foreground underline-offset-4 opacity-0 group-hover/row:opacity-100 hover:text-destructive hover:underline focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
              >
                Archive
              </button>
            )}
            <ChevronRightIcon
              aria-hidden
              className="size-4 text-muted-foreground/60 group-hover/row:text-foreground"
            />
          </>
        )}
      </span>
      <ArchiveDialog
        payGroup={payGroup}
        open={archiving}
        onOpenChange={setArchiving}
      />
    </li>
  );
}
