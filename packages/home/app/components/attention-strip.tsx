import {
  ArrowRightIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { cn } from "@poc/ui/lib/utils";

import { type AttentionItem, inOrder } from "../lib/attention";

const icons = {
  critical: { Icon: ExclamationCircleIcon, className: "text-destructive" },
  warning: {
    Icon: ExclamationTriangleIcon,
    className: "text-amber-600 dark:text-amber-400",
  },
  info: { Icon: InformationCircleIcon, className: "text-muted-foreground" },
} as const;

/**
 * What needs the User's attention, a line each, linking to where they'd
 * deal with it. It puts `items` in their fixed order, and shows nothing at
 * all when there are none. Below them, or alone without any, `note` says
 * what couldn't be found out.
 */
export function AttentionStrip({
  items,
  note,
}: {
  items: readonly AttentionItem[];
  note?: React.ReactNode;
}) {
  if (items.length === 0) return note;
  return (
    <section
      aria-labelledby="needs-attention"
      className="flex flex-col gap-2 border-l-2 border-amber-500 pl-4"
    >
      <h2
        id="needs-attention"
        className="text-xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400"
      >
        Needs attention ({items.length})
      </h2>
      <ul className="flex flex-col gap-1">
        {inOrder(items).map((item) => (
          <li key={item.kind}>
            <Line item={item} />
          </li>
        ))}
      </ul>
      {note}
    </section>
  );
}

function Line({ item: { severity, label, link } }: { item: AttentionItem }) {
  const { Icon, className } = icons[severity];
  const line = "flex w-fit items-start gap-2 py-0.5 text-sm font-medium";
  const content = (
    <>
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", className)} />
      {label}
    </>
  );
  if (!link) return <p className={line}>{content}</p>;
  return (
    <ShellLink
      app={link.app}
      to={link.to}
      className={cn(
        line,
        "group/link rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
      )}
    >
      {content}
      <ArrowRightIcon
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/link:opacity-100 group-focus-visible/link:opacity-100"
      />
    </ShellLink>
  );
}
