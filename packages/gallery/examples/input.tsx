import { Input } from "@poc/ui/components/input";

export function States() {
  return (
    <div className="flex w-72 flex-col gap-3">
      <Input aria-label="Filled" defaultValue="Kenji Tanaka" />
      <Input aria-label="Empty" placeholder="name@example.com" />
      <Input aria-label="Invalid" aria-invalid defaultValue="kenji" />
      <Input aria-label="Disabled" disabled defaultValue="Kenji Tanaka" />
      <Input aria-label="Read only" readOnly defaultValue="Kenji Tanaka" />
      <Input aria-label="File" type="file" />
    </div>
  );
}

export function Focused() {
  return (
    <Input
      autoFocus
      aria-label="Name"
      defaultValue="Kenji Tanaka"
      className="w-72"
    />
  );
}
