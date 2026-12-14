/**
 * PROTOTYPE (#704) variant A, "In the cell": carry-over is one more of a
 * Type's settings. It reads as a third line of the Type's cell, is set in
 * the Type's own dialog, and stacks with the whole set as today: a Policy
 * that changes the cap sets the Allowance and the rest too.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { resolveType } from "../../lib/effective-policy";
import { entrySummary, type Type } from "../../lib/policies";
import { Buttons, FormDialog } from "../policy-dialogs";
import { PolicyGrid, type GridLayer } from "../policy-grid";
import {
  example,
  nothing,
  resolveWhole,
  ruleAt,
  ruleText,
  setRule,
  useRules,
  type Rule,
} from "./model";
import { RuleFields } from "./rule-fields";

function WholeForm({
  type,
  stack,
  close,
}: {
  type: Type;
  stack: GridLayer[];
  close: () => void;
}) {
  const policy = stack.at(-1)!;
  const resolved = resolveWhole(stack, type.id);
  const [rule, setDraft] = useState<Rule>(resolved?.rule ?? nothing);
  const setHere =
    policy.entries[type.id] !== undefined ||
    ruleAt(policy, type.id) !== undefined;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setRule(policy, type.id, rule);
        close();
      }}
    >
      <p className="rounded border border-dashed p-2 text-xs text-muted-foreground">
        Approval, backdating and Allowance, as today (not in this prototype):{" "}
        {entrySummary(resolveType(stack, type.id)?.settings)}.
      </p>
      {resolved ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-medium">Carry-over</legend>
          <RuleFields
            rule={rule}
            onChange={setDraft}
            allowance={resolved.allowance}
          />
          <p className="text-xs text-muted-foreground">{example(rule)}</p>
        </fieldset>
      ) : (
        <p className="text-sm text-muted-foreground">
          It doesn’t count against an Entitlement, so there is nothing to carry
          over.
        </p>
      )}
      {!setHere && policy.country !== null && (
        <p className="text-xs text-muted-foreground">
          Saving sets all of {type.name}’s settings in {policy.name}, as
          changing its Allowance does today.
        </p>
      )}
      <Buttons saving={false} onCancel={close}>
        {setHere && policy.country !== null && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setRule(policy, type.id, null);
              close();
            }}
          >
            Leave to the Policy above
          </Button>
        )}
      </Buttons>
    </form>
  );
}

export function VariantA({
  stack,
  types,
}: {
  stack: GridLayer[];
  types: Type[];
}) {
  useRules();
  const [open, setOpen] = useState<Type>();
  const policy = stack.at(-1)!;
  return (
    <>
      <PolicyGrid
        stack={stack}
        types={types}
        proto={{
          onSettings: setOpen,
          cellExtra: (upTo, layer, type) => {
            const resolved = resolveWhole(upTo, type.id);
            if (!resolved) return null;
            return (
              <span
                className={cn(
                  "block text-xs",
                  resolved.from.id === layer.id
                    ? "text-muted-foreground"
                    : "text-muted-foreground/70",
                )}
              >
                {ruleText(resolved.rule)}
              </span>
            );
          },
        }}
      />
      {open && (
        <FormDialog
          open
          onOpenChange={(isOpen) => !isOpen && setOpen(undefined)}
          title={`${open.name} in ${policy.name}`}
        >
          <WholeForm
            type={open}
            stack={stack}
            close={() => setOpen(undefined)}
          />
        </FormDialog>
      )}
    </>
  );
}
