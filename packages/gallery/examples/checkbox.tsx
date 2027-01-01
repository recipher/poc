import { Checkbox } from "@poc/ui/components/checkbox";
import { Label } from "@poc/ui/components/label";

export function States() {
  return (
    <div className="flex flex-col gap-3">
      <Label>
        <Checkbox /> Not ticked
      </Label>
      <Label>
        <Checkbox defaultChecked /> Ticked
      </Label>
      <Label>
        <Checkbox checked="indeterminate" /> Some of them
      </Label>
      <Label>
        <Checkbox aria-invalid /> Invalid
      </Label>
      <Label>
        <Checkbox aria-invalid defaultChecked /> Invalid and ticked
      </Label>
      <Label>
        <Checkbox disabled /> Disabled
      </Label>
      <Label>
        <Checkbox disabled defaultChecked /> Disabled and ticked
      </Label>
    </div>
  );
}

export function Focused() {
  return (
    <Label>
      <Checkbox autoFocus /> Include Archived Workers
    </Label>
  );
}
