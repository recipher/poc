import * as React from "react";

import { cn } from "../lib/utils";

export interface ViewLinkProps {
  href: string;
  children: React.ReactNode;
  "aria-current"?: "page";
  className: string;
}

interface View<Value extends string> {
  value: Value;
  label: React.ReactNode;
}

interface Shared<Value extends string> {
  /** The group's accessible name. */
  label: string;
  current: Value;
  /** Fills its container, the views sharing the width. */
  fill?: boolean;
}

interface Links<Value extends string> extends Shared<Value> {
  views: readonly (View<Value> & { href: string })[];
  renderLink: (props: ViewLinkProps) => React.ReactElement;
  onChoose?: never;
}

interface Buttons<Value extends string> extends Shared<Value> {
  views: readonly (View<Value> & { href?: never })[];
  onChoose: (value: Value) => void;
  renderLink?: never;
}

/**
 * Chooses how a page shows its content, such as a list or a calendar. Links when
 * each view has an address; buttons when the choice must show before the address
 * can change. Use a `TabBar` for different content, and a `RadioGroup` in a form.
 */
export function ViewSwitch<Value extends string>(
  props: Links<Value> | Buttons<Value>,
) {
  const { label, current, fill = false } = props;
  const className = (value: Value) =>
    cn(
      "flex cursor-pointer items-center justify-center gap-1.5 rounded-sm py-1 whitespace-nowrap",
      // Three with their counts fit a narrow phone.
      fill ? "flex-1 px-2" : "px-3",
      value === current
        ? "bg-background font-medium text-foreground"
        : "text-muted-foreground hover:text-foreground",
    );
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex gap-1 rounded-md bg-muted p-1 text-sm",
        !fill && "w-fit",
      )}
    >
      {props.renderLink
        ? props.views.map((view) => (
            <React.Fragment key={view.value}>
              {props.renderLink({
                href: view.href,
                children: view.label,
                ...(view.value === current
                  ? { "aria-current": "page" as const }
                  : {}),
                className: className(view.value),
              })}
            </React.Fragment>
          ))
        : props.views.map((view) => (
            <button
              key={view.value}
              type="button"
              aria-pressed={view.value === current}
              onClick={() => props.onChoose(view.value)}
              className={className(view.value)}
            >
              {view.label}
            </button>
          ))}
    </div>
  );
}
