/**
 * PROTOTYPE (#704) variant C, "Off the grid": the grid is today's,
 * untouched. Carry-over is a section under it, "What happens when the
 * Leave year ends", one line per Type that counts, edited in place with no
 * dialog and said in a sentence. It stacks on its own; where it comes from
 * is told in words, not columns.
 */
import { cn } from "@poc/ui/lib/utils";

import { tickClass } from "../../lib/dialog-form";
import { daysText, type Type } from "../../lib/policies";
import { PolicyGrid, type GridLayer } from "../policy-grid";
import { example, resolveAlone, ruleAt, setRule, useRules } from "./model";
import { RuleFields } from "./rule-fields";

export function VariantC({
  stack,
  types,
}: {
  stack: GridLayer[];
  types: Type[];
}) {
  useRules();
  const policy = stack.at(-1)!;
  const isDefault = policy.country === null;
  const rows = types
    .filter((type) => !type.archived)
    .flatMap((type) => {
      const resolved = resolveAlone(stack, type.id);
      return resolved ? [{ type, resolved }] : [];
    });
  return (
    <>
      <PolicyGrid stack={stack} types={types} />
      <section aria-labelledby="year-end" className="max-w-4xl">
        <h3 id="year-end" className="text-sm font-medium">
          When the Leave year ends
        </h3>
        <p className="mb-2 text-xs text-muted-foreground">
          What becomes of a Worker’s unused days, for each Type that counts
          against an Entitlement.
        </p>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No Type counts against an Entitlement here.
          </p>
        ) : (
          <ul className="divide-y rounded border text-sm">
            {rows.map(({ type, resolved }) => {
              const setHere = ruleAt(policy, type.id) !== undefined;
              return (
                <li key={type.id} className="flex flex-col gap-2 p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">
                      {type.name}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        {daysText(resolved.allowance)} a year
                      </span>
                    </span>
                    {!isDefault && (
                      <label className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          className={tickClass}
                          checked={setHere}
                          onChange={(event) =>
                            setRule(
                              policy,
                              type.id,
                              event.target.checked ? resolved.rule : null,
                            )
                          }
                        />
                        {setHere
                          ? `Set in ${policy.name}`
                          : `From ${resolved.from.name}: tick to set it here`}
                      </label>
                    )}
                  </div>
                  <div className={cn(!setHere && "opacity-60")}>
                    <RuleFields
                      inline
                      disabled={!setHere}
                      rule={resolved.rule}
                      allowance={resolved.allowance}
                      onChange={(rule) => setRule(policy, type.id, rule)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {example(resolved.rule)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
