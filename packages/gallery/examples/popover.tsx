import { Button } from "@poc/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@poc/ui/components/popover";

function Help({ defaultOpen }: { defaultOpen: boolean }) {
  return (
    <div className="pl-24">
      <Popover defaultOpen={defaultOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline">About Pay dates</Button>
        </PopoverTrigger>
        <PopoverContent aria-label="About Pay dates">
          <PopoverHeader>
            <PopoverTitle>Pay dates</PopoverTitle>
            <PopoverDescription>
              A Pay date on a Holiday moves to the Working day before.
            </PopoverDescription>
          </PopoverHeader>
          <Button size="sm">Choose dates</Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function Closed() {
  return <Help defaultOpen={false} />;
}

export function Open() {
  return <Help defaultOpen />;
}
