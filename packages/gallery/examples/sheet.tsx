import { Button } from "@poc/ui/components/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@poc/ui/components/sheet";

function Filters({
  defaultOpen = true,
  side,
  showCloseButton,
}: {
  defaultOpen?: boolean;
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
}) {
  return (
    <Sheet defaultOpen={defaultOpen}>
      <SheetTrigger asChild>
        <Button variant="outline">Filters</Button>
      </SheetTrigger>
      <SheetContent side={side} showCloseButton={showCloseButton}>
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Choose which Workers to list.</SheetDescription>
        </SheetHeader>
        <p className="px-4">Active, in Brightside Ltd.</p>
        <SheetFooter>
          <Button>Apply</Button>
          <SheetClose asChild>
            <Button variant="outline">Cancel</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function Closed() {
  return <Filters defaultOpen={false} />;
}

export function Right() {
  return <Filters />;
}

export function Left() {
  return <Filters side="left" />;
}

export function Top() {
  return <Filters side="top" />;
}

export function Bottom() {
  return <Filters side="bottom" />;
}

export function WithoutCloseButton() {
  return <Filters showCloseButton={false} />;
}

export function OnAPhone() {
  return <Filters />;
}
