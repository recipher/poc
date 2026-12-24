/**
 * PROTOTYPE, throwaway: three variants of per-Occasion and rolling
 * leave on a Policy's grid, `?variant=A|B|C`, with `?world=es|nl|gb` and
 * `?layer=1|2` picking which Policy is "this Policy". In memory only.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { useSearchParams } from "react-router";

import { PrototypeSwitcher } from "../prototype-switcher";
import type { DialogProps } from "./fields";
import { Family, Grid, Row } from "./grid";
import {
  resolve,
  useWorld,
  worlds,
  type Settings,
  type Type,
  type World,
} from "./model";
import { CellA, DialogA } from "./variant-a";
import { CasesCell, CasesDialog, CellB, DialogB } from "./variant-b";
import { CellC, DialogC } from "./variant-c";

const variants = [
  { key: "A", name: "One dialog, as today" },
  { key: "B", name: "Cases in their own row" },
  { key: "C", name: "Side by side with the layer above" },
];
const start: Settings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 20 },
};

function Policies({
  world,
  index,
  variant,
}: {
  world: World;
  index: number;
  variant: string;
}) {
  const { entries, set } = useWorld(world);
  const [open, setOpen] = useState<{
    type: Type;
    cases?: boolean;
    draft?: Settings;
  }>();
  const stack = world.layers.slice(0, index + 1);
  const policy = stack.at(-1)!;
  const Cell = { A: CellA, B: CellB, C: CellC }[variant] ?? CellA;
  const dialog: DialogProps | undefined = open && {
    type: open.type,
    policy,
    own: entries[policy.key]?.[open.type.id] !== undefined,
    above: resolve(entries, stack.slice(0, -1), open.type.id),
    initial:
      open.draft ?? resolve(entries, stack, open.type.id)?.settings ?? start,
    onSave: (to) => {
      set(policy.key, open.type.id, to);
      setOpen(undefined);
    },
    onClose: () => setOpen(undefined),
  };
  return (
    <>
      <Grid stack={stack}>
        {(["Leave", "Absence"] as const).flatMap((family) => {
          const types = world.types.filter((type) => type.family === family);
          return types.length === 0
            ? []
            : [
                <Family key={family} name={family} span={stack.length + 1} />,
                ...types.flatMap((type) => {
                  const at = (upTo: typeof stack) => {
                    const layer = upTo.at(-1)!;
                    const resolved = resolve(entries, upTo, type.id);
                    const here = resolved?.from.key === layer.key;
                    return {
                      resolved,
                      here,
                      above: here
                        ? resolve(entries, upTo.slice(0, -1), type.id)
                        : undefined,
                      style: cn(
                        "block",
                        here ? "font-medium" : "text-muted-foreground/70",
                      ),
                    };
                  };
                  const listedAnywhere = stack.some((_, i) => {
                    const k = resolve(entries, stack.slice(0, i + 1), type.id)
                      ?.settings.counting;
                    return k?.per === "occasion" && k.listed;
                  });
                  return [
                    <Row
                      key={type.id}
                      heading={type.name}
                      stack={stack}
                      onOpen={() => setOpen({ type })}
                      cell={(_, upTo) => {
                        const { resolved, above, style } = at(upTo);
                        return resolved ? (
                          <span className={style}>
                            <Cell s={resolved.settings} above={above} />
                          </span>
                        ) : (
                          "–"
                        );
                      }}
                    />,
                    ...(variant === "B" && listedAnywhere
                      ? [
                          <Row
                            key={`${type.id}-cases`}
                            heading={
                              <span className="pl-4 font-normal">Cases</span>
                            }
                            stack={stack}
                            onOpen={() => {
                              const k = at(stack).resolved?.settings.counting;
                              if (k?.per === "occasion" && k.listed)
                                setOpen({ type, cases: true });
                            }}
                            cell={(_, upTo) => {
                              const { resolved, above, style } = at(upTo);
                              const k = resolved?.settings.counting;
                              const was = above?.settings.counting;
                              return k?.per === "occasion" && k.listed ? (
                                <span className={style}>
                                  <CasesCell
                                    aboveName={above?.from.name}
                                    k={k}
                                    above={
                                      was?.per === "occasion" && was.listed
                                        ? was
                                        : undefined
                                    }
                                  />
                                </span>
                              ) : (
                                "–"
                              );
                            }}
                          />,
                        ]
                      : []),
                  ];
                }),
              ];
        })}
      </Grid>
      {open &&
        dialog &&
        (variant === "B" ? (
          open.cases ? (
            <CasesDialog {...dialog} />
          ) : (
            <DialogB
              {...dialog}
              onCases={(draft) =>
                setOpen({ type: open.type, cases: true, draft })
              }
            />
          )
        ) : variant === "C" ? (
          <DialogC {...dialog} />
        ) : (
          <DialogA {...dialog} />
        ))}
    </>
  );
}

export function OccasionPolicyPrototype() {
  const [params, setParams] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  const world =
    worlds.find(({ key }) => key === params.get("world")) ?? worlds[0]!;
  const index = params.get("layer") === "1" ? 1 : 2;
  const go = (to: Record<string, string>) =>
    setParams((was) => {
      Object.entries(to).forEach(([key, value]) => was.set(key, value));
      return was;
    });
  return (
    <div className="flex flex-col gap-4 pb-16">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2 text-xs">
        PROTOTYPE: made-up Policies, nothing saved. This Policy is
        {worlds.flatMap((w) =>
          [1, 2].map((i) => (
            <Button
              key={w.key + i}
              type="button"
              size="sm"
              variant={w === world && i === index ? "default" : "outline"}
              onClick={() => go({ world: w.key, layer: String(i) })}
            >
              {w.layers[i]!.name}
            </Button>
          )),
        )}
      </div>
      <Policies
        key={`${world.key}${index}${variant}`}
        world={world}
        index={index}
        variant={variant}
      />
      <PrototypeSwitcher variants={variants} />
    </div>
  );
}
