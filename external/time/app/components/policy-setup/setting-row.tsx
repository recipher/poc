import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";
import { inText } from "../../lib/place-names";

/**
 * One setting in a step: what the new Policy inherits, or what it's
 * changed to with what it inherits struck through, or that it's the same;
 * Change, or Edit once
 * it's set, which opens its dialog in front of the wizard; Withdraw,
 * where it may be withdrawn and isn't; and once changed, Use the parent.
 * What's set in a dialog of its own shows under it, as `children`.
 */
export function SettingRow({
  label,
  inherited,
  changed,
  same = changed === inherited,
  parentName,
  onEdit,
  onKeep,
  withdrawn = false,
  onWithdraw,
  withdrawRefusal,
  children,
}: {
  label: string;
  inherited: string;
  /** What it's changed to, if it is. */
  changed: string | undefined;
  /** Whether that's what it inherits: by their words unless given. */
  same?: boolean;
  parentName: string;
  onEdit: () => void;
  onKeep: () => void;
  /** Whether it's withdrawn here, so Change sets it afresh. */
  withdrawn?: boolean;
  /**
   * Withdraws it, for a Type: its Withdraw shows, and with `withdrawRefusal`
   * shows disabled, saying why.
   */
  onWithdraw?: () => void;
  withdrawRefusal?: string;
  children?: ReactNode;
}) {
  return (
    <li
      aria-label={label}
      className={cn(
        "flex flex-col gap-2 rounded-md border p-3",
        changed !== undefined && !same && "border-primary/40 bg-primary/5",
      )}
    >
      {/* Its name, with its buttons top right; what it is spans below. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <span className="min-w-32 flex-1 self-center text-sm font-medium">
          {label}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            {changed === undefined || withdrawn ? "Change" : "Edit"}
          </Button>
          {onWithdraw && !withdrawn && (
            // A disabled button shows no title, so its wrapper does.
            <span title={withdrawRefusal}>
              <Button
                size="sm"
                variant="outline"
                disabled={withdrawRefusal !== undefined}
                aria-description={withdrawRefusal}
                onClick={onWithdraw}
              >
                Withdraw
              </Button>
            </span>
          )}
          {changed !== undefined && (
            <Button size="sm" variant="ghost" onClick={onKeep}>
              Use {inText(parentName)}
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-0.5">
        {changed !== undefined && <span className="text-sm">{changed}</span>}
        <span
          className={cn(
            "text-xs text-muted-foreground",
            changed !== undefined && !same && "line-through",
          )}
        >
          {same
            ? `The same as ${inText(parentName)}`
            : `${parentName}: ${inherited}`}
        </span>
      </div>
      {children}
    </li>
  );
}
