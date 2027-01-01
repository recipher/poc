import { CalendarIcon, UserIcon } from "@heroicons/react/16/solid";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@poc/ui/components/command";

function Commands({ search }: { search?: string }) {
  return (
    <Command>
      <CommandInput
        aria-label="Search"
        placeholder="Search"
        defaultValue={search}
        {...(search !== undefined && { value: search })}
      />
      <CommandList>
        <CommandEmpty>Nothing matches.</CommandEmpty>
        <CommandGroup heading="Go to">
          <CommandItem>
            <UserIcon />
            Workers
            <CommandShortcut>⌘W</CommandShortcut>
          </CommandItem>
          <CommandItem>
            <CalendarIcon />
            Holidays
            <CommandShortcut>⌘H</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Show">
          <CommandItem data-checked>Active</CommandItem>
          <CommandItem>Archived</CommandItem>
          <CommandItem disabled>Blocked</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

export function List() {
  return (
    <div className="w-80 rounded-xl border">
      <Commands />
    </div>
  );
}

export function NothingMatches() {
  return (
    <div className="w-80 rounded-xl border">
      <Commands search="Zebra" />
    </div>
  );
}

export function InADialog() {
  return (
    <CommandDialog open title="Search" description="Search the platform">
      <Commands />
    </CommandDialog>
  );
}
