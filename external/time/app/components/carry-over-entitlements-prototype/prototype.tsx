/**
 * PROTOTYPE (#707), throwaway: three variants of how the Entitlements tab
 * shows Carry-overs and how an Administrator puts one right, switchable
 * via `?variant=`, in place of the real tab's body. The tabs and page
 * around it are real; the Workers, Carry-overs and Adjustments are fake,
 * in memory (an Adjustment made here is gone on reload), with today
 * fixed at 10 Feb 2027.
 */
import { useState } from "react";
import { useSearchParams } from "react-router";

import { shortDayText } from "../../lib/days";
import { PrototypeSwitcher } from "../prototype-switcher";
import { allSeen, today, workers as seeded } from "./model";
import { AdjustDialog, type Target } from "./shared";
import { MadeUp, VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";
import { VariantD } from "./variant-d";
import { VariantE } from "./variant-e";

const variants = [
  { key: "A", name: "In the cell, the rest in the dialog" },
  { key: "B", name: "The Worker’s ledger, three years across" },
  { key: "C", name: "Carry-overs as a view of their own" },
  { key: "E", name: "A’s table and dialog, C’s Carry-overs view, a search" },
  { key: "D", name: "B as a list and a page, one Type at a time" },
];

export function CarryOverEntitlementsPrototype() {
  const [params] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  const [workers, setWorkers] = useState(seeded);
  const [target, setTarget] = useState<Target>();
  const seen = allSeen(workers);
  const props = { seen, adjust: setTarget };
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="rounded-md border border-dashed border-fuchsia-400 bg-fuchsia-50 px-3 py-2 text-sm dark:bg-fuchsia-950">
        <strong>PROTOTYPE, fake Workers.</strong> Today is {shortDayText(today)}
        . Adjustments made here aren’t saved.
      </p>
      {variant === "B" ? (
        <VariantB {...props} />
      ) : variant === "C" ? (
        <VariantC {...props} />
      ) : variant === "E" ? (
        <VariantE {...props} />
      ) : variant === "D" ? (
        <VariantD {...props} />
      ) : (
        <VariantA {...props} />
      )}
      <AdjustDialog
        target={target}
        onClose={() => setTarget(undefined)}
        onAdd={({ worker, cell }, made) =>
          setWorkers((list) =>
            list.map((entry) =>
              entry.id !== worker.id
                ? entry
                : {
                    ...entry,
                    cells: entry.cells.map((own) =>
                      own.type.id !== cell.type.id
                        ? own
                        : {
                            ...own,
                            adjustments: [
                              ...own.adjustments,
                              { ...made, id: `made-${Date.now()}` },
                            ],
                          },
                    ),
                  },
            ),
          )
        }
      >
        {(variant === "A" || variant === "E") && target && (
          <MadeUp seen={target.seen} />
        )}
      </AdjustDialog>
      <PrototypeSwitcher variants={variants} />
    </div>
  );
}
