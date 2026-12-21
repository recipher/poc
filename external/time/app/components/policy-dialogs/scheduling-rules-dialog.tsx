import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useRef, useState } from "react";

import type { Resolved } from "../../lib/effective-policy";
import {
  byCounting,
  countsInHours,
  settingsValues,
  type DayUnit,
  type PolicyEntry,
  type Type,
  type TypeSettings,
} from "../../lib/policies";
import {
  contradictionsOf,
  hasRuleLength,
  limitKinds,
  ruleKindNames,
  ruleText,
  type SchedulingRule,
  type SchedulingRuleKind,
  type SchedulingRuleUnit,
} from "../../lib/scheduling";
import { useDialogForm } from "../../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";

/**
 * Where a new Limit of each kind starts: France's 4 weeks, Denmark's 1,
 * and Denmark's month's notice.
 */
const freshLength = {
  mostInOneBlock: { amount: 4, unit: "weeks" },
  shortestBlock: { amount: 1, unit: "weeks" },
  notice: { amount: 1, unit: "months" },
} as const satisfies Record<SchedulingRuleKind, SchedulingRule["length"]>;

/** The units each kind's length may be in, as its select offers them. */
const unitsOf = (kind: SchedulingRuleKind): [SchedulingRuleUnit, string][] =>
  kind === "notice"
    ? [
        ["days", "Days"],
        ["weeks", "Weeks"],
        ["months", "Months"],
      ]
    : [
        ["days", "Days"],
        ["weeks", "Weeks"],
      ];

/** A rule as the dialog edits it: its kind, its length as typed, and a key. */
interface Editing {
  key: number;
  kind: SchedulingRuleKind;
  amount: string;
  unit: SchedulingRuleUnit;
}

/** What an edited rule comes to, its amount `NaN` while it isn't a number. */
const ruleOf = ({ kind, amount, unit }: Editing): SchedulingRule =>
  // The select offers months for notice alone.
  ({
    kind,
    length: {
      amount: amount.trim() === "" ? Number.NaN : Number(amount),
      unit,
    },
  }) as SchedulingRule;

/**
 * Sets `type`'s Scheduling rules in `policy` (ADR 0099): so far its Limits,
 * each a kind chosen from a select, a Limit on a Block's length in days
 * (whole and half) or whole weeks, notice's in whole days, weeks or
 * months, edited in place, removable, its card sentence
 * shown under it as it's typed. Contradictions draw an amber note and
 * still save. The rules are part of the Type's whole set of settings, so
 * saving sets all of them in `policy`, copied from the layer above where
 * it sets none, which it says. An empty list saves, overriding the layer
 * above.
 */
export function SchedulingRulesDialog({
  type,
  policy,
  entry,
  above,
  open,
  onOpenChange,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const settings = entry && entry !== "withdrawn" ? entry : above?.settings;
  const perYear =
    settings &&
    byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (counting) => counting,
      arrival: () => undefined,
    });
  const note =
    above &&
    (entry === undefined
      ? `Saving sets all of ${type.name}’s settings in ${titleName(policy)}, copied from ${above.from.name}: later changes there won’t reach it.`
      : `${type.name} is set in ${titleName(policy)}. To use ${above.from.name}’s Scheduling rules again, hand back all of its settings from its own cell.`);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name}’s Scheduling rules in ${titleName(policy)}`}
      description={`When and in what shape ${type.name} is taken. None is ever refused: each is shown to the Worker and their Approvers.`}
    >
      {open && settings && perYear && (
        <SchedulingRulesForm
          type={type}
          settings={settings}
          inherited={above && countsInHours(above.settings) ? "hours" : "days"}
          rules={perYear.schedulingRules ?? []}
          note={note}
          close={close}
        />
      )}
    </FormDialog>
  );
}

function SchedulingRulesForm({
  type,
  settings,
  inherited,
  rules,
  note,
  close,
}: {
  type: Type;
  settings: TypeSettings;
  /** The unit the layers above come to, which its amounts are in if it leaves its own to them. */
  inherited: DayUnit;
  rules: readonly SchedulingRule[];
  note: string | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors } = useDialogForm(close);
  const next = useRef(rules.length);
  const [editing, setEditing] = useState<Editing[]>(() =>
    rules.map(({ kind, length }, key) => ({
      key,
      kind,
      amount: String(length.amount),
      unit: length.unit,
    })),
  );
  const [kind, setKind] = useState<SchedulingRuleKind>("mostInOneBlock");
  const change = (key: number, to: Partial<Editing>) =>
    setEditing((all) =>
      all.map((rule) => (rule.key === key ? { ...rule, ...to } : rule)),
    );
  const sent = editing.map(ruleOf);
  const contradictions = contradictionsOf(sent.filter(hasRuleLength));
  // The Type's other settings, sent whole as they are.
  const rest = Object.entries(settingsValues(settings, inherited)).filter(
    ([field]) => field !== "schedulingRules",
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown under the rules.
      noValidate
      aria-label={`${type.name}’s Scheduling rules`}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="intent" value="set-type" />
      <input type="hidden" name="typeId" value={type.id} />
      {rest.map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <input
        type="hidden"
        name="schedulingRules"
        value={JSON.stringify(sent)}
      />
      <section aria-labelledby={`${id}-limits`} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`${id}-limits`} className="text-sm font-medium">
            Limits
          </h3>
          <div className="flex items-center gap-2">
            <Select
              value={kind}
              onValueChange={(value) => setKind(value as SchedulingRuleKind)}
            >
              <SelectTrigger aria-label="Kind of Limit" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {limitKinds.map((option) => (
                  <SelectItem key={option} value={option}>
                    {ruleKindNames[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setEditing((all) => [
                  ...all,
                  {
                    key: next.current++,
                    kind,
                    amount: String(freshLength[kind].amount),
                    unit: freshLength[kind].unit,
                  },
                ])
              }
            >
              <PlusIcon aria-hidden className="size-4" />
              Add
            </Button>
          </div>
        </div>
        {editing.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            None. Saving with none sets none here, whatever the layer above
            says.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {editing.map((rule) => {
              const name = ruleKindNames[rule.kind];
              const length = ruleOf(rule);
              return (
                <li key={rule.key} className="flex flex-col gap-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-36 font-medium">{name}</span>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={rule.kind === "notice" ? 1 : 0.5}
                      step={
                        rule.kind === "notice" || rule.unit === "weeks"
                          ? 1
                          : 0.5
                      }
                      aria-label={`${name} length`}
                      className="w-20"
                      value={rule.amount}
                      onChange={(event) =>
                        change(rule.key, { amount: event.target.value })
                      }
                    />
                    <Select
                      value={rule.unit}
                      onValueChange={(value) =>
                        change(rule.key, {
                          unit: value as SchedulingRuleUnit,
                        })
                      }
                    >
                      <SelectTrigger aria-label={`${name} in`} className="w-28">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {unitsOf(rule.kind).map(([unit, label]) => (
                          <SelectItem key={unit} value={unit}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${name}`}
                      onClick={() =>
                        setEditing((all) =>
                          all.filter(({ key }) => key !== rule.key),
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                  {hasRuleLength(length) && (
                    <p className="text-xs text-muted-foreground">
                      {ruleText(length)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {contradictions.map((line) => (
        <p key={line} className="text-xs font-medium text-amber-700">
          {line}
        </p>
      ))}
      {errors.schedulingRules && (
        <p className="text-xs font-medium text-destructive">
          {errors.schedulingRules}
        </p>
      )}
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}
