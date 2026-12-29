/**
 * PROTOTYPE C: no steps and no Review page. The whole Policy is one sheet,
 * beside what the Policy above gives, like the grid it ends up as. A panel
 * beside it holds the review as it grows, with Add always there, and turns
 * into a setting's form while one is open. The sheet never moves.
 */
import { Button } from "@poc/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";

import { inText } from "../../lib/place-names";
import { familyNames } from "../../lib/policies";
import { listedName } from "../policy-setup/copied-policy";
import { TemplateNotes } from "../policy-setup/template-notes";
import type { VariantProps } from "./prototype";

const groupNames = { base: "Base Policy", ...familyNames };

export function VariantC({ setup, onAdd }: VariantProps) {
  const { state, title, parentName } = setup;
  const [editing, setEditing] = useState<string>();
  const close = () => setEditing(undefined);
  const open = setup.settings.find(
    ({ part, steps }) => part === editing || steps?.part === editing,
  );
  return (
    <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_28rem]">
      <div className="flex min-w-0 flex-col gap-4 pb-20">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Start from</span>
          <Select
            value={state.template ? "template" : (state.sourceId ?? "nothing")}
            onValueChange={(value) => {
              close();
              if (value === "nothing") state.startFromNothing();
              else if (value === "template") state.startFromTemplate();
              else state.copyFrom(value);
            }}
          >
            <SelectTrigger aria-label="Start from" className="w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nothing">
                Nothing: all as {inText(parentName)}
              </SelectItem>
              {state.fresh?.template && (
                <SelectItem value="template">{title} template</SelectItem>
              )}
              {setup.sources.map((source) => (
                <SelectItem key={source.id} value={source.id}>
                  A copy of {inText(listedName(source))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {state.template && (
          <details className="text-[13px]">
            <summary className="cursor-pointer font-medium">
              What to know before relying on this template
            </summary>
            <div className="pt-2">
              <TemplateNotes template={state.template} />
            </div>
          </details>
        )}
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-44 py-2 pr-3 font-medium">Setting</th>
              <th className="py-2 pr-3 font-medium">{parentName}</th>
              <th className="py-2 pr-3 font-medium">{title}</th>
            </tr>
          </thead>
          <tbody>
            {(["base", "leave", "absence"] as const).map((group) => (
              <Fragment key={group}>
                <tr>
                  <th
                    colSpan={3}
                    className="bg-muted/60 px-2 py-1.5 text-left text-xs font-medium"
                  >
                    {groupNames[group]}
                  </th>
                </tr>
                {setup.settings
                  .filter((setting) => setting.group === group)
                  .map((setting) => {
                    const { part, label, changed, same, steps } = setting;
                    const own = changed !== undefined && !same;
                    return (
                      <Fragment key={part}>
                        <tr
                          className={cn(
                            "border-b align-top",
                            own && "bg-primary/5",
                            editing === part && "bg-primary/10",
                          )}
                        >
                          <th className="px-2 py-2.5 text-left font-medium">
                            {label}
                          </th>
                          <td
                            className={cn(
                              "py-2.5 pr-3 text-xs text-muted-foreground",
                              own && "line-through",
                            )}
                          >
                            {setting.inherited}
                          </td>
                          <td className="p-1">
                            <button
                              type="button"
                              aria-label={`Set ${label}`}
                              onClick={() => setEditing(part)}
                              className={cn(
                                "w-full rounded-md border border-dashed border-transparent p-1.5 text-left text-xs hover:border-primary",
                                changed === undefined &&
                                  "text-muted-foreground",
                              )}
                            >
                              {changed === undefined
                                ? "The same"
                                : same
                                  ? "Set here, the same"
                                  : changed}
                            </button>
                          </td>
                        </tr>
                        {steps && (
                          <tr
                            className={cn(
                              "border-b text-xs text-muted-foreground",
                              editing === steps.part && "bg-primary/10",
                            )}
                          >
                            <th className="py-1 pl-6 text-left font-normal">
                              Steps
                            </th>
                            <td />
                            <td className="p-1">
                              <button
                                type="button"
                                aria-label={`Set ${label}’s Steps`}
                                onClick={() => setEditing(steps.part)}
                                className="w-full rounded-md border border-dashed border-transparent p-1.5 text-left hover:border-primary"
                              >
                                {steps.text}
                              </button>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <aside
        aria-label={open ? open.label : "Review"}
        className="lg:sticky lg:top-16 lg:max-h-[calc(100svh-15.5rem)] lg:self-start lg:overflow-y-auto lg:border-l lg:pl-6"
      >
        {open && editing ? (
          <div className="flex flex-col gap-3 pb-4 [&_form>div.grid]:grid-cols-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">
                {open.label}
                {editing !== open.part && "’s Steps"}
              </h3>
              {editing === open.part && (
                <div className="flex gap-1">
                  {open.changed !== undefined && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        open.keep();
                        close();
                      }}
                    >
                      Use {inText(open.parentName)}
                    </Button>
                  )}
                  {open.withdraw &&
                    !open.withdrawn &&
                    !open.withdrawRefusal && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          open.withdraw!();
                          close();
                        }}
                      >
                        Withdraw
                      </Button>
                    )}
                </div>
              )}
            </div>
            {setup.form(editing, { onDone: close, onCancel: close })}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold">Review</h3>
            {setup.review}
            <div className="sticky bottom-0 border-t bg-background py-3">
              <Button
                className="w-full"
                disabled={setup.working}
                onClick={onAdd}
              >
                Add Policy
              </Button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
