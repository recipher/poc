import { cn } from "@poc/ui/lib/utils";
import { Link, type To } from "react-router";

export function ViewSwitch({
  label,
  views,
}: {
  label: string;
  views: { label: string; to: To; current: boolean }[];
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit gap-1 rounded-md bg-muted p-1 text-sm"
    >
      {views.map((view) => (
        <Link
          key={view.label}
          to={view.to}
          aria-current={view.current ? "page" : undefined}
          className={cn(
            "rounded-sm px-3 py-1 text-muted-foreground",
            view.current && "bg-background font-medium text-foreground",
          )}
        >
          {view.label}
        </Link>
      ))}
    </div>
  );
}
