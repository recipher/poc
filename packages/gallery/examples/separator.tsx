import { Separator } from "@poc/ui/components/separator";

export function Directions() {
  return (
    <div className="flex w-72 flex-col gap-3 text-sm">
      <p>Brightside Ltd</p>
      <Separator />
      <div className="flex gap-3">
        <span>42 Workers</span>
        <Separator orientation="vertical" />
        <span>3 Pay groups</span>
      </div>
    </div>
  );
}
