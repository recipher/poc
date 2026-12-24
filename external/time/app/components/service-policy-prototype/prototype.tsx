/**
 * PROTOTYPE, throwaway: three variants of per-Worker Leave years and
 * Steps on a Policy's grid, `?variant=A|B|C`, with `?world=jp|at|kr|gb` and
 * `?layer=1|2` picking which Policy is "this Policy". In memory only.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";

import { SettingRow } from "../policy-setup/setting-row";
import { PrototypeSwitcher } from "../prototype-switcher";
import { Family, Grid, Row } from "./grid";
import {
  amountText,
  leaveYearText,
  lengthText,
  resolve,
  useWorld,
  waitingNote,
  worlds,
  type Layer,
  type Leave,
  type World,
} from "./model";
import {
  Box,
  Foot,
  Hint,
  Note,
  type LeaveProps,
  type LeaveYearProps,
} from "./shared";
import { CellA, LeaveA, LeaveYearA } from "./variant-a";
import { CellB, LeaveB, LeaveYearB, StepsCell, StepsDialog } from "./variant-b";
import { CellC, LeaveC, LeaveYearC } from "./variant-c";

const variants = [
  { key: "A", name: "All in today’s dialogs" },
  { key: "B", name: "Steps in their own row" },
  { key: "C", name: "A ledger, with what someone would get" },
];
type Part = "leaveYear" | "leave" | "steps";

const summary = ({ allowance, steps, unit }: Leave) => {
  const last = steps.at(-1);
  return `${amountText(allowance, unit)}${
    last
      ? `, rising to ${amountText(last.amount, unit)} at ${lengthText(last.months)}`
      : ""
  }`;
};

/** Whichever of `variant`'s dialogs sets `part` of the last of `stack`. */
function Dialogs({
  variant,
  part,
  stack,
  start,
  set,
  onClose,
}: {
  variant: string;
  part: Part | undefined;
  stack: Layer[];
  start: string;
  set: (patch: Partial<Layer>) => void;
  onClose: () => void;
}) {
  if (!part) return null;
  const policy = stack.at(-1)!;
  const above = stack.slice(0, -1);
  const leaveYear = resolve(stack, "leaveYear")!.value;
  const leave = resolve(stack, "leave")!.value;
  if (part === "leaveYear") {
    const props: LeaveYearProps = {
      policy,
      initial: leaveYear,
      above: resolve(above, "leaveYear"),
      leave,
      start,
      onSave: (to) => {
        set({ leaveYear: to });
        onClose();
      },
      onClose,
    };
    const Pick = { A: LeaveYearA, B: LeaveYearB, C: LeaveYearC }[variant]!;
    return <Pick {...props} />;
  }
  const props: LeaveProps = {
    policy,
    initial: leave,
    above: resolve(above, "leave"),
    leaveYear,
    start,
    onSave: (to) => {
      set({ leave: to });
      onClose();
    },
    onClose,
  };
  if (part === "steps") return <StepsDialog {...props} />;
  const Pick = { A: LeaveA, B: LeaveB, C: LeaveC }[variant]!;
  return <Pick {...props} />;
}

/** Setting up a new Account Policy: the two steps this changes, together. */
function Wizard({
  world,
  country,
  variant,
  onClose,
}: {
  world: World;
  country: Layer[];
  variant: string;
  onClose: () => void;
}) {
  const parent = country.at(-1)!;
  const [draft, setDraft] = useState<Layer>({
    key: "new",
    name: `Globex in ${parent.name}`,
    workers: 5,
  });
  const [part, setPart] = useState<Part>();
  const stack = [...country, draft];
  const year = resolve(country, "leaveYear")!.value;
  const leave = resolve(country, "leave")!.value;
  const set = (patch: Partial<Layer>) => setDraft({ ...draft, ...patch });
  const steps = ({ steps: list, unit }: Leave) =>
    list
      .map(
        ({ months, amount }) =>
          `${lengthText(months)}: ${amountText(amount, unit)}`,
      )
      .join(" · ") || "None";
  const note = waitingNote(
    resolve(stack, "leaveYear")!.value,
    resolve(stack, "leave")!.value,
  );
  return (
    <>
      <Box
        wide
        title={`Set up the ${draft.name} Policy`}
        description={`Everything starts as ${parent.name}’s. Change only what differs: the rest follows ${parent.name} when it changes.`}
        onClose={onClose}
      >
        <h3 className="text-sm font-medium">Step 2: Base Policy</h3>
        <ul>
          <SettingRow
            label="Leave year starts"
            inherited={leaveYearText(year)}
            changed={draft.leaveYear && leaveYearText(draft.leaveYear)}
            parentName={parent.name}
            onEdit={() => setPart("leaveYear")}
            onKeep={() => set({ leaveYear: undefined })}
          />
        </ul>
        <h3 className="text-sm font-medium">Step 3: Leave</h3>
        <ul className="flex flex-col gap-2">
          <SettingRow
            label="Annual leave"
            inherited={
              variant === "B"
                ? amountText(leave.allowance, leave.unit)
                : summary(leave)
            }
            changed={
              draft.leave &&
              (variant === "B"
                ? amountText(draft.leave.allowance, draft.leave.unit)
                : summary(draft.leave))
            }
            parentName={parent.name}
            onEdit={() => setPart("leave")}
            onKeep={() => set({ leave: undefined })}
          />
          {variant === "B" && (
            <div className="pl-6">
              <SettingRow
                label="Annual leave’s Steps"
                inherited={steps(leave)}
                changed={draft.leave && steps(draft.leave)}
                parentName={parent.name}
                onEdit={() => setPart("steps")}
                onKeep={() => set({ leave: undefined })}
              />
            </div>
          )}
        </ul>
        {note && <Note>{note}</Note>}
        <Hint>
          PROTOTYPE: two of the wizard’s five steps, shown together. Add Policy
          only closes it.
        </Hint>
        <Foot onSave={onClose} onClose={onClose} label="Add Policy" />
      </Box>
      <Dialogs
        variant={variant}
        part={part}
        stack={stack}
        start={world.start}
        set={set}
        onClose={() => setPart(undefined)}
      />
    </>
  );
}

function Policies({
  world,
  index,
  variant,
}: {
  world: World;
  index: number;
  variant: string;
}) {
  const { layers, set } = useWorld(world);
  const [part, setPart] = useState<Part>();
  const [wizard, setWizard] = useState(false);
  const stack = layers.slice(0, index + 1);
  const policy = stack.at(-1)!;
  const note = waitingNote(
    resolve(stack, "leaveYear")!.value,
    resolve(stack, "leave")!.value,
  );
  const at = (
    upTo: Layer[],
    of: "leaveYear" | "leave",
    show: (here: boolean) => ReactNode,
  ) => {
    const here = upTo.at(-1)![of] !== undefined;
    return (
      <span
        className={cn(
          "block",
          here ? "font-medium text-foreground" : "text-muted-foreground/70",
        )}
      >
        {show(here)}
      </span>
    );
  };
  /** The layer above's Annual leave, where this one sets its own. */
  const over = (upTo: Layer[], here: boolean) =>
    here && upTo.length > 2 ? resolve(upTo.slice(0, -1), "leave") : undefined;
  return (
    <>
      <Grid stack={stack}>
        <Row
          heading="Leave year starts"
          stack={stack}
          onOpen={() => setPart("leaveYear")}
          cell={(_, upTo) =>
            at(upTo, "leaveYear", () =>
              leaveYearText(resolve(upTo, "leaveYear")!.value),
            )
          }
        />
        <Row
          heading="Holidays"
          stack={stack}
          onOpen={() => {}}
          cell={() => <span className="text-muted-foreground/70">Fixed</span>}
        />
        <Family name="Leave" span={stack.length + 1} />
        <Row
          heading="Annual leave"
          stack={stack}
          onOpen={() => setPart("leave")}
          cell={(_, upTo) =>
            at(upTo, "leave", (here) => {
              const leave = resolve(upTo, "leave")!.value;
              const above = over(upTo, here);
              return variant === "A" ? (
                <CellA leave={leave} above={above} />
              ) : variant === "B" ? (
                <CellB leave={leave} />
              ) : (
                <CellC leave={leave} above={above} />
              );
            })
          }
        />
        {variant === "B" && (
          <Row
            heading={<span className="pl-4 font-normal">Steps</span>}
            stack={stack}
            onOpen={() => setPart("steps")}
            cell={(_, upTo) =>
              at(upTo, "leave", (here) => (
                <StepsCell
                  leave={resolve(upTo, "leave")!.value}
                  above={over(upTo, here)}
                />
              ))
            }
          />
        )}
        {["Protected days", "Scheduling rules"].map((heading) => (
          <Row
            key={heading}
            heading={<span className="pl-4 font-normal">{heading}</span>}
            stack={stack}
            onOpen={() => {}}
            cell={() => (
              <span className="text-xs text-muted-foreground/70">None</span>
            )}
          />
        ))}
      </Grid>
      {variant === "B" && note && (
        <div className="max-w-3xl">
          <Note>{note}</Note>
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => setWizard(true)}
      >
        Set up another Account’s Policy (the wizard)
      </Button>
      <Dialogs
        variant={variant}
        part={part}
        stack={stack}
        start={world.start}
        set={(patch) => set(policy.key, patch)}
        onClose={() => setPart(undefined)}
      />
      {wizard && (
        <Wizard
          world={world}
          country={layers.slice(0, 2)}
          variant={variant}
          onClose={() => setWizard(false)}
        />
      )}
    </>
  );
}

export function ServicePolicyPrototype() {
  const [params, setParams] = useSearchParams();
  const asked = params.get("variant") ?? "A";
  const variant = variants.some(({ key }) => key === asked) ? asked : "A";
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
        {worlds.flatMap((each) =>
          [1, 2].map((i) => (
            <Button
              key={each.key + i}
              type="button"
              size="sm"
              variant={each === world && i === index ? "default" : "outline"}
              onClick={() => go({ world: each.key, layer: String(i) })}
            >
              {each.layers[i]!.name}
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
