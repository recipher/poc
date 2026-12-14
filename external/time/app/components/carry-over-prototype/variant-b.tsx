/**
 * PROTOTYPE (#704) variant B, "A row of its own": under each Type that
 * counts, the grid has a Carry-over row, read left to right like the rest
 * and bold where a Policy sets it. It stacks on its own: an Account can
 * change the cap and leave the Allowance to its Country. The Type's cell
 * and dialog are today's, untouched.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import type { Type } from "../../lib/policies";
import { Buttons, FormDialog } from "../policy-dialogs";
import { PolicyGrid, type GridLayer } from "../policy-grid";
import {
  example,
  resolveAlone,
  ruleAt,
  ruleText,
  setRule,
  useRules,
  type Rule,
} from "./model";
import { RuleFields } from "./rule-fields";

function AloneForm({
  type,
  stack,
  close,
}: {
  type: Type;
  stack: GridLayer[];
  close: () => void;
}) {
  const policy = stack.at(-1)!;
  const above = stack.slice(0, -1);
  const resolved = resolveAlone(stack, type.id)!;
  const fromAbove = above.length > 0 ? resolveAlone(above, type.id) : undefined;
  const [rule, setDraft] = useState<Rule>(resolved.rule);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setRule(policy, type.id, rule);
        close();
      }}
    >
      {fromAbove && (
        <p className="text-xs text-muted-foreground">
          {fromAbove.from.name} gives: {ruleText(fromAbove.rule).toLowerCase()}.
        </p>
      )}
      <RuleFields
        rule={rule}
        onChange={setDraft}
        allowance={resolved.allowance}
      />
      <p className="text-xs text-muted-foreground">{example(rule)}</p>
      <Buttons saving={false} onCancel={close}>
        {fromAbove && ruleAt(policy, type.id) && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setRule(policy, type.id, null);
              close();
            }}
          >
            Leave to {fromAbove.from.name}
          </Button>
        )}
      </Buttons>
    </form>
  );
}

export function VariantB({
  stack,
  types,
}: {
  stack: GridLayer[];
  types: Type[];
}) {
  useRules();
  const [open, setOpen] = useState<Type>();
  const policy = stack.at(-1)!;
  const cell = "block w-full rounded px-2 py-1 text-left text-xs";
  return (
    <>
      <PolicyGrid
        stack={stack}
        types={types}
        proto={{
          rowAfter: (type) => {
            if (!resolveAlone(stack, type.id) || type.archived) return null;
            return (
              <tr key={`${type.id}-carry-over`}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b bg-background py-1 pr-3 pl-4 text-left text-xs font-normal text-muted-foreground"
                >
                  ↳ Carry-over
                </th>
                {stack.map((layer, index) => {
                  const resolved = resolveAlone(
                    stack.slice(0, index + 1),
                    type.id,
                  );
                  const own = layer.id === policy.id;
                  const style = cn(
                    cell,
                    resolved && ruleAt(layer, type.id)
                      ? "font-medium"
                      : "text-muted-foreground/70",
                  );
                  const text = resolved ? ruleText(resolved.rule) : "–";
                  return (
                    <td
                      key={layer.id}
                      className={cn(
                        "border-b border-l p-0.5 align-top",
                        own && "bg-primary/5",
                      )}
                    >
                      {own && resolved ? (
                        <button
                          type="button"
                          className={cn(style, "hover:bg-muted")}
                          onClick={() => setOpen(type)}
                        >
                          {text}
                        </button>
                      ) : (
                        <span className={style}>{text}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          },
        }}
      />
      {open && (
        <FormDialog
          open
          onOpenChange={(isOpen) => !isOpen && setOpen(undefined)}
          title={`${open.name}’s carry-over in ${policy.name}`}
        >
          <AloneForm
            type={open}
            stack={stack}
            close={() => setOpen(undefined)}
          />
        </FormDialog>
      )}
    </>
  );
}
