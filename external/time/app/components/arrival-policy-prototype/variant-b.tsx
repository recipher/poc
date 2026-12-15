/**
 * PROTOTYPE (#802), variant B, "A sentence and a timeline": a cell draws
 * the Window as a bar, the dialog is one sentence filled in over it, and
 * Protected days are a row of their own under the Type that carries.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";

import { tickClass } from "../../lib/dialog-form";
import { Buttons, FormDialog } from "../policy-dialogs";
import { Num, Pick } from "./fields";
import { Family, Grid, Row } from "./grid";
import {
  approvalText,
  carryText,
  exampleText,
  forText,
  fresh,
  headline,
  opensText,
  resolve,
  ruleDays,
  spanText,
  typeName,
  types,
  type ArrivalRule,
  type Counts,
  type FakeType,
  type Settings,
  type VariantProps,
} from "./model";
import { expiries, expiryOf, monthsOf, spanUnits } from "./options";

/** The Window as a bar, its length by the square root, so 8 weeks and 18 years both show. */
function Timeline({
  rule,
  above,
  labels,
}: {
  rule: ArrivalRule;
  above?: ArrivalRule;
  labels?: boolean;
}) {
  const at = (days: number) =>
    25 + Math.sign(days) * Math.sqrt(Math.abs(days)) * (days < 0 ? 2 : 0.9);
  const bar = (r: ArrivalRule) => {
    const left = at(-ruleDays.before(r));
    return {
      left: `${left}%`,
      width: `${Math.min(99, at(ruleDays.after(r))) - left}%`,
    };
  };
  return (
    <span className="block py-1">
      <span className="relative block h-3">
        <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
        {above && (
          <span
            className="absolute top-0 h-3 rounded-full border border-dashed border-muted-foreground"
            style={bar(above)}
          />
        )}
        <span
          className="absolute top-0.5 h-2 rounded-full bg-primary/60"
          style={bar(rule)}
        />
        <span
          className="absolute -top-0.5 h-4 w-0.5 bg-foreground"
          style={{ left: "25%" }}
        />
      </span>
      <span
        className={cn(
          "mt-1 flex justify-between text-xs",
          labels && "text-muted-foreground",
        )}
      >
        <span>{rule.opens === 0 ? "On the day" : opensText(rule)}</span>
        <span>{spanText(rule.closes)} after</span>
      </span>
    </span>
  );
}

function Cell({ settings, here }: { settings?: Settings; here: boolean }) {
  if (!settings) return <>–</>;
  return (
    <span className={cn("block", !here && "opacity-60")}>
      <span className={cn("block", here && "font-medium")}>
        {headline(settings)}
        {settings.counts === "arrival" &&
          settings.arrival.blocks !== null &&
          ` × ${settings.arrival.blocks} ${settings.arrival.blocks === 1 ? "Block" : "Blocks"}`}
      </span>
      {settings.counts === "arrival" ? (
        <Timeline rule={settings.arrival} />
      ) : (
        <span className="block text-xs text-muted-foreground">
          {settings.counts === "year"
            ? carryText(settings.year)
            : approvalText(settings)}
        </span>
      )}
    </span>
  );
}

export function VariantB({ book, set, stack }: VariantProps) {
  const [open, setOpen] = useState<{ type: FakeType; protect: boolean }>();
  const policy = stack.at(-1)!;
  const above = open && resolve(book, stack.slice(0, -1), open.type.id);
  const entry = open && book[policy.key][open.type.id];
  const initial = entry ?? above?.settings ?? fresh;
  const close = () => setOpen(undefined);
  return (
    <>
      <Grid stack={stack}>
        {["Leave", "Absence"].map((family) => (
          <Fragment key={family}>
            <Family name={family} span={stack.length + 1} />
            {types
              .filter((type) => type.family === family)
              .map((type) => (
                <Fragment key={type.id}>
                  <Row
                    heading={type.name}
                    stack={stack}
                    onOpen={() => setOpen({ type, protect: false })}
                    cell={(layer, upTo) => (
                      <Cell
                        settings={resolve(book, upTo, type.id)?.settings}
                        here={book[layer.key][type.id] !== undefined}
                      />
                    )}
                  />
                  {resolve(book, stack, type.id)?.settings.counts ===
                    "year" && (
                    <Row
                      heading={
                        <span className="pl-4 font-normal">
                          Protected when off on
                        </span>
                      }
                      stack={stack}
                      onOpen={() => setOpen({ type, protect: true })}
                      cell={(layer, upTo) => {
                        const rules =
                          resolve(book, upTo, type.id)?.settings.year
                            .protectedBy ?? [];
                        return (
                          <span
                            className={cn(
                              "block text-xs",
                              !book[layer.key][type.id] && "opacity-60",
                            )}
                          >
                            {rules.length === 0
                              ? "Nothing"
                              : rules.map((rule) => (
                                  <span
                                    key={rule.typeId}
                                    className="flex justify-between"
                                  >
                                    <span>{typeName(rule.typeId)}</span>
                                    <span>{forText(rule.months)}</span>
                                  </span>
                                ))}
                          </span>
                        );
                      }}
                    />
                  )}
                </Fragment>
              ))}
          </Fragment>
        ))}
      </Grid>
      {open && (
        <FormDialog
          open
          onOpenChange={close}
          title={
            open.protect
              ? `What protects ${open.type.name} in ${policy.name}`
              : `${open.type.name} in ${policy.name}`
          }
          description={
            open.protect
              ? `Days a Worker couldn’t take because they were off are kept beyond the most carried over. Saving sets all of ${open.type.name}’s settings here.`
              : undefined
          }
        >
          {open.protect ? (
            <ProtectForm
              own={open.type.id}
              initial={initial}
              close={close}
              save={(next) => set(policy.key, open.type.id, next)}
            />
          ) : (
            <SentenceForm
              initial={initial}
              above={above}
              close={close}
              save={(next) => set(policy.key, open.type.id, next)}
              handBack={entry && above && `Use ${above.from.name}’s`}
            />
          )}
        </FormDialog>
      )}
    </>
  );
}

function SentenceForm({
  initial,
  above,
  close,
  save,
  handBack,
}: {
  initial: Settings;
  above: ReturnType<typeof resolve>;
  close: () => void;
  save: (next: Settings | undefined) => void;
  handBack: string | undefined;
}) {
  const [draft, setDraft] = useState(initial);
  const rule = draft.arrival;
  const patch = (next: Partial<ArrivalRule>) =>
    setDraft({ ...draft, arrival: { ...rule, ...next } });
  const aboveRule =
    above?.settings.counts === "arrival" ? above.settings.arrival : undefined;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(draft);
        close();
      }}
    >
      <p className="text-sm leading-11">
        A Worker{" "}
        <Pick
          label="Approval"
          value={draft.approval ? "ask" : "tell"}
          options={[
            ["ask", "asks for"],
            ["tell", "records"],
          ]}
          onChange={(value) =>
            setDraft({ ...draft, approval: value === "ask" })
          }
        />{" "}
        it, and may take{" "}
        <Pick<Counts>
          label="Counts"
          value={draft.counts}
          options={[
            ["no", "any amount"],
            ["year", "so much each Leave year"],
            ["arrival", "so much for each Arrival"],
          ]}
          onChange={(counts) => setDraft({ ...draft, counts })}
        />
        {draft.counts === "no" && "."}
        {draft.counts === "year" && (
          <>
            :{" "}
            <Num
              label="Allowance"
              value={draft.year.allowance}
              onChange={(allowance) =>
                setDraft({ ...draft, year: { ...draft.year, allowance } })
              }
            />{" "}
            days. {carryText(draft.year)}.
          </>
        )}
        {draft.counts === "arrival" && (
          <>
            :{" "}
            {rule.allowance !== null && (
              <Num
                label="Allowance"
                value={rule.allowance}
                onChange={(allowance) => patch({ allowance })}
              />
            )}{" "}
            <Pick
              label="Unit"
              value={rule.allowance === null ? "none" : rule.unit}
              options={[
                ["weeks", "weeks"],
                ["days", "Working days"],
                ["none", "no limit but the Window"],
              ]}
              onChange={(unit) =>
                patch(
                  unit === "none"
                    ? { allowance: null, several: null }
                    : { unit, allowance: rule.allowance ?? 12 },
                )
              }
            />
            {rule.allowance !== null && (
              <>
                {" "}
                (
                <Pick
                  label="For two or more children"
                  value={rule.several === null ? "same" : "other"}
                  options={[
                    ["same", "the same"],
                    ["other", "another amount"],
                  ]}
                  onChange={(value) =>
                    patch({ several: value === "same" ? null : rule.allowance })
                  }
                />{" "}
                {rule.several !== null && (
                  <Num
                    label="Allowance for two or more children"
                    value={rule.several}
                    onChange={(several) => patch({ several })}
                  />
                )}{" "}
                for two or more children)
              </>
            )}
            , from{" "}
            <Num
              label="Weeks before"
              value={rule.opens}
              onChange={(opens) => patch({ opens })}
            />{" "}
            weeks before the child arrives to{" "}
            <Num
              label="Closes"
              min={1}
              value={rule.closes.n}
              onChange={(n) => patch({ closes: { ...rule.closes, n } })}
            />{" "}
            <Pick
              label="Closes in"
              value={rule.closes.of}
              options={spanUnits}
              onChange={(of) => patch({ closes: { ...rule.closes, of } })}
            />{" "}
            after, in{" "}
            <Pick
              label="Most Blocks"
              value={rule.blocks === null ? "any" : String(rule.blocks)}
              options={[
                ["any", "any number of Blocks"],
                ["1", "1 Block"],
                ["2", "up to 2 Blocks"],
                ["3", "up to 3 Blocks"],
                ["4", "up to 4 Blocks"],
              ]}
              onChange={(value) =>
                patch({ blocks: value === "any" ? null : Number(value) })
              }
            />
            .
          </>
        )}
      </p>
      {draft.counts === "arrival" && (
        <div className="rounded-md border p-3">
          <Timeline rule={rule} above={aboveRule} labels />
          <p className="mt-2 text-xs text-muted-foreground">
            {exampleText(rule)}
            {aboveRule &&
              above &&
              ` Dashed: ${above.from.name}’s, ${headline(above.settings)}.`}
          </p>
        </div>
      )}
      <Buttons saving={false} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              save(undefined);
              close();
            }}
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </form>
  );
}

export function ProtectForm({
  own,
  initial,
  close,
  save,
  note,
}: {
  note?: string;
  own: string;
  initial: Settings;
  close: () => void;
  save: (next: Settings) => void;
}) {
  const [rules, setRules] = useState(initial.year.protectedBy);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save({ ...initial, year: { ...initial.year, protectedBy: rules } });
        close();
      }}
    >
      {types
        .filter(({ id }) => id !== own)
        .map(({ id, name }) => {
          const rule = rules.find(({ typeId }) => typeId === id);
          return (
            <div key={id} className="flex h-9 items-center gap-2 text-sm">
              <label className="flex w-44 items-center gap-2">
                <input
                  type="checkbox"
                  className={tickClass}
                  checked={rule !== undefined}
                  onChange={() =>
                    setRules(
                      rule
                        ? rules.filter((r) => r !== rule)
                        : [...rules, { typeId: id, months: 12 }],
                    )
                  }
                />
                {name}
              </label>
              {rule && (
                <Pick
                  label={`Kept after ${name}`}
                  value={expiryOf(rule.months)}
                  options={expiries}
                  onChange={(expiry) =>
                    setRules(
                      rules.map((r) =>
                        r === rule ? { ...r, months: monthsOf(expiry) } : r,
                      ),
                    )
                  }
                />
              )}
            </div>
          );
        })}
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      <Buttons saving={false} onCancel={close} />
    </form>
  );
}
