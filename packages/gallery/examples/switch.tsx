import { Label } from "@poc/ui/components/label";
import { Switch } from "@poc/ui/components/switch";

export function States() {
  return (
    <div className="flex flex-col gap-3">
      <Label>
        <Switch /> Off
      </Label>
      <Label>
        <Switch defaultChecked /> On
      </Label>
      <Label>
        <Switch size="sm" /> Small, off
      </Label>
      <Label>
        <Switch size="sm" defaultChecked /> Small, on
      </Label>
      <Label>
        <Switch aria-invalid /> Invalid
      </Label>
      <Label>
        <Switch disabled /> Disabled, off
      </Label>
      <Label>
        <Switch disabled defaultChecked /> Disabled, on
      </Label>
    </div>
  );
}

export function Focused() {
  return (
    <Label>
      <Switch autoFocus /> Email me
    </Label>
  );
}
