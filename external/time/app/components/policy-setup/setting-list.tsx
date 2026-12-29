import { cn } from "@poc/ui/lib/utils";

import { groups, type Setting } from "./settings-of";

/** How an item stands out: green where it's changed, amber where it's withdrawn. */
const looks = {
  changed: {
    item: "rounded-l-none border-green-600 bg-green-50 text-green-900 hover:bg-green-100 dark:border-green-400 dark:bg-green-950/40 dark:text-green-100 dark:hover:bg-green-950",
    current: "bg-green-200/70 dark:bg-green-900",
    says: "text-green-800 dark:text-green-200",
  },
  withdrawn: {
    item: "rounded-l-none border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-400 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950",
    current: "bg-amber-200/70 dark:bg-amber-900",
    says: "text-amber-800 dark:text-amber-200",
  },
} as const;

/** One line of the list: a setting's name and what it comes to, in full in its title. */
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
  const look = is && looks[is];
  return (
    <li aria-label={name}>
      <button
        type="button"
        aria-current={current || undefined}
        disabled={disabled}
        onClick={onChoose}
        className={cn(
          "flex w-full items-baseline gap-2 rounded-md border-l-3 border-transparent px-2.5 py-1 text-left hover:bg-muted/60",
          current && "bg-muted",
          look?.item,
          current && look?.current,
        )}
      >
        <span
          className={cn(
            "max-w-[60%] shrink-0 text-sm wrap-anywhere",
            look && "font-medium",
          )}
        >
          {name}
          {is === "changed" && <span className="sr-only">, changed</span>}
        </span>{" "}
        <span
          title={says}
          className={cn(
            "ml-auto min-w-0 truncate text-xs",
            look?.says ?? "text-muted-foreground",
          )}
        >
          {says}
        </span>
      </button>
    </li>
  );
}

/**
 * Every setting of a Policy being set up, by group, under what it starts
 * from: each with what it comes to, and standing out where it's changed or
 * withdrawn here. One set to what it would be anyway says so, as it no
 * longer follows the Policy above.
 */
export function SettingList({
  settings,
  startsFrom,
  current,
  disabled,
  onChoose,
  className,
}: {
  settings: readonly Setting[];
  /** What it starts from, in a few words. */
  startsFrom: string;
  /** The part chosen. */
  current: string;
  /** Whether none can be chosen yet. */
  disabled: boolean;
  onChoose: (part: string) => void;
  className?: string;
}) {
  return (
    <nav aria-label="Settings" className={cn("flex-col gap-2", className)}>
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
