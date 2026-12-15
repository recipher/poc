/** PROTOTYPE (#802), throwaway: the Policies grid's table, as it is today. */
import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";

import type { Layer } from "./model";

export function Grid({
  stack,
  children,
}: {
  stack: Layer[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-5xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="w-48 min-w-40" />
            {stack.map((layer, index) => (
              <th
                key={layer.key}
                className={cn(
                  "min-w-48 border-b border-l px-3 py-2 text-left align-bottom font-medium",
                  index === stack.length - 1 && "bg-primary/5",
                )}
              >
                {layer.name}
                <span className="block text-xs font-normal text-muted-foreground">
                  {index === stack.length - 1
                    ? "This Policy: click a cell to change it"
                    : "Open to change"}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Family({ name, span }: { name: string; span: number }) {
  return (
    <tr>
      <th
        colSpan={span}
        className="pt-4 pb-1 text-left text-xs font-medium text-muted-foreground"
      >
        {name}
      </th>
    </tr>
  );
}

export function Row({
  heading,
  stack,
  cell,
  onOpen,
}: {
  heading: ReactNode;
  stack: Layer[];
  cell: (layer: Layer, upTo: Layer[]) => ReactNode;
  onOpen: () => void;
}) {
  return (
    <tr>
      <th className="border-b py-2 pr-3 text-left align-top font-medium">
        {heading}
      </th>
      {stack.map((layer, index) => {
        const own = index === stack.length - 1;
        const content = cell(layer, stack.slice(0, index + 1));
        const style = "block w-full rounded px-2 py-1.5 text-left";
        return (
          <td
            key={layer.key}
            className={cn(
              "border-b border-l p-0.5 align-top",
              own && "bg-primary/5",
            )}
          >
            {own ? (
              <button
                type="button"
                className={cn(style, "hover:bg-muted")}
                onClick={onOpen}
              >
                {content}
              </button>
            ) : (
              <span className={style}>{content}</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}
