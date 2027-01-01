import { ArrowPathIcon, PlusIcon, TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";

export function Variants() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button>Save</Button>
      <Button variant="outline">Cancel</Button>
      <Button variant="secondary">Export</Button>
      <Button variant="ghost">Clear</Button>
      <Button variant="destructive">Delete</Button>
      <Button variant="link">Show history</Button>
    </div>
  );
}

export function Sizes() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="xs">Extra small</Button>
      <Button size="sm">Small</Button>
      <Button>Default</Button>
      <Button size="lg">Large</Button>
    </div>
  );
}

export function Icons() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button>
        <PlusIcon data-icon="inline-start" />
        Add Worker
      </Button>
      <Button variant="outline">
        Refresh
        <ArrowPathIcon data-icon="inline-end" />
      </Button>
      <Button size="icon-xs" variant="outline" aria-label="Delete Ana Silva">
        <TrashIcon />
      </Button>
      <Button size="icon-sm" variant="outline" aria-label="Delete Ana Silva">
        <TrashIcon />
      </Button>
      <Button size="icon" variant="outline" aria-label="Delete Ana Silva">
        <TrashIcon />
      </Button>
      <Button size="icon-lg" variant="outline" aria-label="Delete Ana Silva">
        <TrashIcon />
      </Button>
    </div>
  );
}

export function Disabled() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button disabled>Save</Button>
      <Button disabled variant="outline">
        Cancel
      </Button>
      <Button disabled variant="destructive">
        Delete
      </Button>
    </div>
  );
}

export function Focused() {
  return <Button autoFocus>Save</Button>;
}
