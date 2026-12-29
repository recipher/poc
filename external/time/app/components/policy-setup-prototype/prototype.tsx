/**
 * PROTOTYPE, throwaway: three variants of setting a Policy up in a page of
 * its own, `?variant=A|B|C`. The setup so far is kept above them, so
 * switching variant keeps every change made.
 */
import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { useSearchParams } from "react-router";

import type { ListedPolicy } from "../../data/policies-data";
import type { LayerAddress } from "../../lib/effective-policy";
import { inText, possessive } from "../../lib/place-names";
import { BackLink } from "../back-link";
import { PrototypeSwitcher } from "../prototype-switcher";
import { useSetup } from "./use-setup";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { key: "A", name: "Steps, edited in place" },
  { key: "B", name: "List and detail" },
  { key: "C", name: "One sheet, with a side panel" },
];

export function PolicySetupPrototype({
  layer,
  listed,
  title,
  fromTemplate,
}: {
  layer: LayerAddress<string>;
  listed: ListedPolicy[];
  title: string;
  fromTemplate: boolean;
}) {
  const [params] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  const [reviewing, setReviewing] = useState(false);
  const [added, setAdded] = useState(false);
  const { state, ready } = useSetup({
    layer,
    listed,
    title,
    fromTemplate,
    reviewing: reviewing || variant === "C",
  });
  const props = ready && {
    setup: ready,
    onReviewing: setReviewing,
    onAdd: () => setAdded(true),
  };
  return (
    <>
      <div className="flex flex-col gap-1 pb-4">
        <BackLink to="/policies">Policies</BackLink>
        <h2 className="text-lg font-semibold">Set up the {title} Policy</h2>
        {ready && (
          <p className="max-w-3xl text-[13px] text-muted-foreground">
            Everything starts as {possessive(ready.parentName)}. Change only
            what differs: the rest follows {inText(ready.parentName)} when it
            changes.
          </p>
        )}
      </div>
      {added ? (
        <div className="flex max-w-3xl flex-col items-start gap-3 pb-20">
          <p className="text-sm font-medium">
            PROTOTYPE: nothing was added. This is what would be sent.
          </p>
          <Button variant="outline" size="sm" onClick={() => setAdded(false)}>
            Back to setting it up
          </Button>
          <pre className="w-full overflow-x-auto rounded-md border p-3 text-xs">
            {JSON.stringify(state.sent, null, 2)}
          </pre>
        </div>
      ) : !props ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : variant === "B" ? (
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

export interface VariantProps {
  setup: NonNullable<ReturnType<typeof useSetup>["ready"]>;
  onReviewing: (reviewing: boolean) => void;
  onAdd: () => void;
}
