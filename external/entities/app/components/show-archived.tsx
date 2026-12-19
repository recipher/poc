import { Switch } from "@poc/ui/components/switch";

/**
 * A list's Show archived switch, at the end of its line: `checked` says
 * whether its Archived rows show.
 */
export function ShowArchived({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
      Show archived
    </label>
  );
}
