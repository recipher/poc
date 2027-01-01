import { Checkbox } from "@poc/ui/components/checkbox";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";

export function States() {
  return (
    <div className="flex w-72 flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Above its control</Label>
        <Input id="name" defaultValue="Kenji Tanaka" />
      </div>
      <Label>
        <Checkbox /> Around its control
      </Label>
      <div className="flex items-center gap-2">
        <Checkbox id="disabled" disabled />
        <Label htmlFor="disabled">Beside a disabled control</Label>
      </div>
    </div>
  );
}
