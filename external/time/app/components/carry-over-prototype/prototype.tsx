/**
 * PROTOTYPE (#704), throwaway: three variants of where a Policy's
 * carry-over rule lives, switchable via `?variant=`, on the real Policy
 * pages (`/policies/default`, `/policies/:country/:accountId?`). The
 * Policies are real; the carry-over rules are in memory and never saved.
 */
import { useSearchParams } from "react-router";

import type { Type } from "../../lib/policies";
import type { GridLayer } from "../policy-grid";
import { PrototypeSwitcher } from "../prototype-switcher";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { key: "A", name: "In the cell, one of the Type’s settings" },
  { key: "B", name: "A row of its own, stacking alone" },
  { key: "C", name: "Off the grid, edited in place" },
];

export function CarryOverPrototype(props: {
  stack: GridLayer[];
  types: Type[];
}) {
  const [params] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  return (
    <>
      {variant === "B" ? (
        <VariantB {...props} />
      ) : variant === "C" ? (
        <VariantC {...props} />
      ) : (
        <VariantA {...props} />
      )}
      <PrototypeSwitcher variants={variants} />
    </>
  );
}
