import { cn } from "@poc/ui/lib/utils";
import type { Ref } from "react";

import { groups, type Setting } from "./settings-of";

function Item({
  name,
  says,
  is,
  current,
  disabled,
  onChoose,
}: {
  name: string;
  says: string;
  is?: "changed" | "withdrawn" | undefined;
  current: boolean;
  disabled: boolean;
  onChoose: () => void;
}) {
  return (
    <li aria-label={name}>
      <button
        type="button"
        aria-current={current || undefined}
        disabled={disabled}
        onClick={onChoose}
        className={cn(
          "flex w-full cursor-pointer items-baseline gap-2 border-l-3 px-2.5 py-1 text-left focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed",
          // What's set here looks as it does in the grid on the Policy's page.
          // It takes no Tone: it's a fact, neither a result nor a worry.
          is
            ? "rounded-r-md border-primary bg-primary/5 hover:bg-primary/10"
            : "rounded-md border-transparent hover:bg-muted/60",
          current && (is ? "bg-primary/10" : "bg-muted"),
        )}
      >
        <span
          className={cn(
            "max-w-3/5 shrink-0 text-sm wrap-anywhere",
            is && "font-medium",
            is === "withdrawn" && "line-through",
          )}
        >
          {name}
          {is === "changed" && <span className="sr-only">, changed</span>}
        </span>{" "}
        <span
          title={says}
          className={cn(
            "ml-auto min-w-0 truncate text-xs",
            !is && "text-muted-foreground",
          )}
        >
          {says}
        </span>
      </button>
    </li>
  );
}

export function SettingList({
  ref,
  settings,
  startsFrom,
  current,
  disabled,
  onChoose,
  className,
}: {
  /** Takes focus where nothing in it is chosen, as at the review. */
  ref: Ref<HTMLElement>;
  settings: readonly Setting[];
  startsFrom: string;
  current: string;
  disabled: boolean;
  onChoose: (part: string) => void;
  className?: string;
}) {
  return (
    <nav
      ref={ref}
      tabIndex={-1}
      aria-label="Settings"
      className={cn("flex-col gap-2 outline-none", className)}
    >
      <ul>
        <Item
          name="Start from"
          says={startsFrom}
          current={current === "start"}
          disabled={disabled}
          onChoose={() => onChoose("start")}
        />
      </ul>
      {groups.map(([group, groupName]) => {
        const its = settings.filter((one) => one.group === group);
        return (
          its.length > 0 && (
            <div key={group}>
              <h3 className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
                {groupName}
              </h3>
              <ul>
                {its.map(({ part, name, inherited, here }) => (
                  <Item
                    key={part}
                    name={name}
                    says={
                      here?.is === "same"
                        ? "Set here, the same"
                        : (here?.says ?? inherited)
                    }
                    is={here?.is === "same" ? undefined : here?.is}
                    current={current === part}
                    disabled={disabled}
                    onChoose={() => onChoose(part)}
                  />
                ))}
              </ul>
            </div>
          )
        );
      })}
    </nav>
  );
}
