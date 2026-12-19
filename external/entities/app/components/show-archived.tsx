import { Switch } from "@poc/ui/components/switch";

/**
 * A list's Show archived switch, below it at its end: `checked` says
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
    <label className="flex items-center gap-2 self-end text-xs text-muted-foreground">
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
      Show archived
    </label>
  );
}
