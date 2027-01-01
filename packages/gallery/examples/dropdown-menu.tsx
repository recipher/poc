import { useEffect } from "react";
import type { ReactNode } from "react";
import { PencilIcon, TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";

function Trigger() {
  return (
    <DropdownMenuTrigger asChild>
      <Button variant="outline">Actions</Button>
    </DropdownMenuTrigger>
  );
}

export function Closed() {
  return (
    <DropdownMenu>
      <Trigger />
    </DropdownMenu>
  );
}

/**
 * A menu that starts open, on the item whose text starts with `highlighted`.
 * With one it isn’t modal: the page behind is then left in reach of screen
 * readers, and axe has nothing to excuse.
 */
function OpenMenu({
  highlighted,
  children,
}: {
  highlighted?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (highlighted === undefined) return;
    // Once the menu has opened and taken focus.
    const timer = setTimeout(() => {
      const items = document.querySelectorAll<HTMLElement>("[role^=menuitem]");
      const item = [...items].find((each) =>
        each.textContent.startsWith(highlighted),
      );
      if (!item) throw new Error(`There’s no “${highlighted}” in the menu.`);
      item.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, [highlighted]);
  return (
    <DropdownMenu defaultOpen modal={highlighted === undefined}>
      {children}
    </DropdownMenu>
  );
}

function Actions({ highlighted }: { highlighted?: string }) {
  return (
    <OpenMenu highlighted={highlighted}>
      <Trigger />
      <DropdownMenuContent className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Kenji Tanaka</DropdownMenuLabel>
          <DropdownMenuItem>
            <PencilIcon />
            Edit
            <DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem inset>Copy the address</DropdownMenuItem>
          <DropdownMenuItem disabled>Change the Pay group</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">
          <TrashIcon />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </OpenMenu>
  );
}

export function Open() {
  return <Actions />;
}

export function ItemHighlighted() {
  return <Actions highlighted="Edit" />;
}

export function InsetHighlighted() {
  return <Actions highlighted="Copy the address" />;
}

export function DestructiveHighlighted() {
  return <Actions highlighted="Delete" />;
}

function Settings({ highlighted }: { highlighted?: string }) {
  return (
    <OpenMenu highlighted={highlighted}>
      <Trigger />
      <DropdownMenuContent className="w-56">
        <DropdownMenuLabel>Show</DropdownMenuLabel>
        <DropdownMenuCheckboxItem checked>Active</DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem>Archived</DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem disabled>Blocked</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Order by</DropdownMenuLabel>
        <DropdownMenuRadioGroup value="name">
          <DropdownMenuRadioItem value="name">Name</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="date">Start date</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </OpenMenu>
  );
}

export function Choices() {
  return <Settings />;
}

export function TickedHighlighted() {
  return <Settings highlighted="Active" />;
}

export function RadioHighlighted() {
  return <Settings highlighted="Name" />;
}

export function SubmenuOpen() {
  return (
    <DropdownMenu defaultOpen>
      <Trigger />
      <DropdownMenuContent className="w-56">
        <DropdownMenuItem>Edit</DropdownMenuItem>
        {/* Held open: the menu’s own opening undoes `defaultOpen`. */}
        <DropdownMenuSub open>
          <DropdownMenuSubTrigger>Move to</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem>Monthly</DropdownMenuItem>
            <DropdownMenuItem>Weekly</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
