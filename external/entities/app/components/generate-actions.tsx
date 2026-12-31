import { Button } from "@poc/ui/components/button";
import { Link, type To } from "react-router";

export function GenerateActions({
  disabled,
  cancel,
}: {
  disabled: boolean;
  cancel: To;
}) {
  return (
    <div className="flex gap-2">
      <Button type="submit" disabled={disabled}>
        Generate
      </Button>
      <Button variant="outline" asChild>
        <Link to={cancel}>Cancel</Link>
      </Button>
    </div>
  );
}
