import {
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
} from "@heroicons/react/20/solid";
import { cn } from "cn";
import * as React from "react";

import { Button } from "../components/button";
import { useBesideList } from "../lib/beside-list";
import { aroundControl, focusNearest } from "../lib/focus";
import type { Noun } from "../lib/noun";

type Icon = React.ComponentType<React.ComponentProps<"svg">>;

/**
 * An icon and a line of the App's own, in the middle of a space with nothing in
 * it. Only for what none of the messages beside it can say: `NothingYet`,
 * `NoMatch`, `NothingChosen`, `CouldntLoad` and `RecordNotFound` hold the standard
 * wording, and take the App's `Noun`. For one empty value or cell write
 * "None yet".
 */
function EmptyState({
  icon: Icon,
  className,
  children,
}: {
  icon: Icon;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 py-16 text-center text-muted-foreground",
        className,
      )}
    >
      <Icon aria-hidden className="size-5" />
      <p>{children}</p>
    </div>
  );
}

function Message({
  icon: Icon,
  title,
  heading = false,
  line,
  action,
  ...props
}: {
  icon: Icon;
  title: string;
  heading?: boolean;
  line?: React.ReactNode;
  action?: React.ReactNode;
  role?: "alert";
}) {
  const Title = heading ? "h2" : "p";
  return (
    <div
      className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm"
      {...props}
    >
      <Icon aria-hidden className="size-5 text-muted-foreground" />
      <Title data-slot="message-title" className="font-medium">
        {title}
      </Title>
      {line && (
        <p className="max-w-full text-balance wrap-anywhere text-muted-foreground">
          {line}
        </p>
      )}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

/**
 * In place of a list's rows when its search or filters leave none: it names them,
 * and offers to clear them. `filters` are the chips of those in use, from `inUse`
 * in `patterns/filters`. A list with none in use is empty, not narrowed: that's
 * `NothingYet`.
 *
 * `onClear` clears the search and every filter, with `cleared` from the same place.
 * The button goes with the message, so put focus somewhere that stays, such as the
 * list's region: a `ListAndDetail` does.
 */
function NoMatch({
  noun,
  query = "",
  filters = [],
  onClear,
}: {
  noun: Pick<Noun, "many">;
  query?: string;
  filters?: readonly string[];
  onClear: () => void;
}) {
  const search = query.trim();
  const inUse = filters.join(", ");
  // The chip of Show Archived, alone.
  const onlyArchived = !search && inUse === "Archived";
  return (
    <Message
      icon={MagnifyingGlassIcon}
      title={
        onlyArchived ? `No Archived ${noun.many}` : `No ${noun.many} match`
      }
      line={
        onlyArchived
          ? undefined
          : !search
            ? `Filters in use: ${inUse}.`
            : inUse
              ? `You searched for “${search}”, with these filters: ${inUse}.`
              : `You searched for “${search}”.`
      }
      action={
        <Button size="sm" variant="outline" onClick={onClear}>
          {!search
            ? "Clear filters"
            : inUse
              ? "Clear search and filters"
              : "Clear search"}
        </Button>
      }
    />
  );
}

/**
 * In place of a list that has no records at all. For a User who may add one,
 * `renderAdd` draws the link or button that does, and must pass on every prop it's
 * given: "Add a Worker". For one who may not, leave it out, and give a `line` only
 * if it can say what makes them appear: "Pay runs appear here once a Schedule is
 * Live."
 *
 * For a list that's good to have empty, say what its records wait for instead:
 * `waiting="to decide"` reads "No requests to decide". When a search or filter
 * left nothing, use `NoMatch`.
 */
function NothingYet({
  icon,
  ...list
}: { icon: Icon } & (
  | {
      noun: Noun;
      renderAdd?: (props: { children: React.ReactNode }) => React.ReactElement;
      line?: string;
      waiting?: undefined;
    }
  | { noun: Pick<Noun, "many">; waiting: string }
)) {
  if (list.waiting !== undefined) {
    return (
      <Message icon={icon} title={`No ${list.noun.many} ${list.waiting}`} />
    );
  }
  const { noun, renderAdd, line } = list;
  return (
    <Message
      icon={icon}
      title={`No ${noun.many} yet`}
      line={line}
      action={
        renderAdd && (
          <Button size="sm" variant="outline" asChild>
            {renderAdd({ children: `Add ${noun.a} ${noun.one}` })}
          </Button>
        )
      }
    />
  );
}

/**
 * Where a record opens beside its list, until one is chosen: "Choose a Worker". A
 * control's placeholder says the same in its own text.
 */
function NothingChosen({
  icon,
  noun,
}: {
  icon: Icon;
  noun: Pick<Noun, "one" | "a">;
}) {
  return <Message icon={icon} title={`Choose ${noun.a} ${noun.one}`} />;
}

/**
 * In place of a list that couldn't load, with "Try again". It takes no error: log
 * that, and never show it. `part` makes it one muted line, for a part of a page
 * whose rest did load. `retrying` disables the button while `onRetry` runs. Once it
 * works the button goes, so focus moves to the nearest thing around it with
 * `tabIndex={-1}`, or else the page's `<main>`.
 *
 * A whole page that fails is the error boundary's, and a failed save is a toast.
 */
function CouldntLoad({
  noun,
  part = false,
  retrying = false,
  onRetry,
}: {
  noun: Pick<Noun, "many">;
  part?: boolean;
  retrying?: boolean;
  onRetry: () => void;
}) {
  const button = React.useRef<HTMLButtonElement>(null);
  const pressed = React.useRef(false);
  React.useEffect(() => {
    const around = aroundControl(button.current);
    return () => {
      if (pressed.current) focusNearest(around);
    };
  }, []);

  const title = `Couldn’t load ${noun.many}`;
  const retry = (
    <Button
      ref={button}
      size="sm"
      variant="outline"
      disabled={retrying}
      onClick={() => {
        pressed.current = true;
        onRetry();
      }}
    >
      Try again
    </Button>
  );
  return part ? (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground"
    >
      <p>{title}.</p>
      {retry}
    </div>
  ) : (
    <Message
      role="alert"
      icon={ExclamationTriangleIcon}
      title={title}
      line="Something went wrong. Try again in a moment."
      action={retry}
    />
  );
}

/**
 * In place of a record whose link finds nothing the User may see. It gives both
 * possible causes without saying which, so that a hidden record isn't revealed:
 * draw it alike for both. In a `ListAndDetail` it points at the list too. For an
 * address that's no record's, use `@poc/chrome`'s `StatusPage`.
 */
function RecordNotFound({
  icon,
  noun,
}: {
  icon: Icon;
  noun: Pick<Noun, "one">;
}) {
  const besideList = useBesideList();
  const causes = "The link may be wrong, or you may not have access.";
  return (
    <Message
      icon={icon}
      heading
      title={`${noun.one} not found`}
      line={besideList ? `${causes} Choose another from the list.` : causes}
    />
  );
}

/**
 * The title of the message drawn in place of a list's rows, for a `WhileLoading`'s
 * `result`, or "" where there's none. An alert, as `CouldntLoad` is, says itself.
 */
const messageIn = (drawn: HTMLElement) =>
  drawn.querySelector(":not([role=alert]) > [data-slot=message-title]")
    ?.textContent ?? "";

export {
  CouldntLoad,
  EmptyState,
  messageIn,
  NoMatch,
  NothingChosen,
  NothingYet,
  RecordNotFound,
};
