/**
 * PROTOTYPE (#802), throwaway: variants of a per-Arrival Type on a
 * Policy's grid, `?variant=A|B|C|D`, in place of the grid on any Policy's page.
 * The Types and Policies are made up and in memory: `?layer=` picks which of
 * the Default, the United Kingdom and Acme is "this Policy".
 */
import { Button } from "@poc/ui/components/button";
import { useSearchParams } from "react-router";

import { PrototypeSwitcher } from "../prototype-switcher";
import { layers, useBook } from "./model";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { key: "D", name: "One dialog, Protected days in their own row" },
  { key: "A", name: "One dialog, as today" },
  { key: "B", name: "A sentence and a timeline" },
  { key: "C", name: "A table per way of counting" },
];

export function ArrivalPolicyPrototype() {
  const [params, setParams] = useSearchParams();
  const { book, set } = useBook();
  const variant = params.get("variant") ?? "D";
  const at = layers.findIndex(({ key }) => key === params.get("layer"));
  const index = at < 0 ? 2 : at;
  const props = { book, set, stack: layers.slice(0, index + 1) };
  return (
    <div className="flex flex-col gap-4 pb-16">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2 text-xs">
        PROTOTYPE: made-up Policies, nothing saved. This Policy is
        {layers.map((layer, i) => (
          <Button
            key={layer.key}
            type="button"
            size="sm"
            variant={i === index ? "default" : "outline"}
            onClick={() =>
              setParams(
                (was) => {
                  was.set("layer", layer.key);
                  return was;
                },
                { replace: true, preventScrollReset: true },
              )
            }
          >
            {layer.name}
          </Button>
        ))}
      </div>
      {variant === "B" ? (
        <VariantB key={index} {...props} />
      ) : variant === "C" ? (
        <VariantC key={index} {...props} />
      ) : (
        <VariantA
          key={`${variant}${index}`}
          {...props}
          protectRow={variant !== "A"}
        />
      )}
      <PrototypeSwitcher variants={variants} />
    </div>
  );
}
