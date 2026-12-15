/**
 * PROTOTYPE (#802), variant A, "One dialog, as today": a cell says it in
 * three lines, and the Type's one settings dialog chooses how it counts.
 * Variant D is A with `protectRow`: Protected days in a row of their own.
 */
import { PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState, type ReactNode } from "react";

import { tickClass } from "../../lib/dialog-form";
import { Buttons, FormDialog } from "../policy-dialogs";
import { Num, Pick } from "./fields";
import { Family, Grid, Row } from "./grid";
import { ProtectForm } from "./variant-b";
import {
  approvalText,
  blocksText,
  carryText,
  exampleText,
  forText,
  fresh,
  typeName,
  headline,
  lessThan,
  protectedText,
  resolve,
  types,
  windowText,
  type ArrivalRule,
  type FakeType,
  type Settings,
  type VariantProps,
  type YearRule,
} from "./model";
import { expiries, expiryOf, monthsOf, spanUnits } from "./options";

function Cell({
  settings,
  here,
  protectRow,
}: {
  settings?: Settings;
  here: boolean;
  protectRow: boolean;
}) {
  if (!settings) return <>–</>;
  const small = cn("block text-xs", here && "text-muted-foreground");
  return (
    <span className={cn("block", !here && "text-muted-foreground/70")}>
      <span className={cn("block", here && "font-medium")}>
        {headline(settings)}
      </span>
      {settings.counts === "arrival" && (
        <span className={small}>
          {windowText(settings.arrival)} · {blocksText(settings.arrival)}
        </span>
      )}
      {!(protectRow && settings.counts === "arrival") && (
        <span className={small}>{approvalText(settings)}</span>
      )}
      {settings.counts === "year" && (
        <>
          <span className={small}>{carryText(settings.year)}</span>
          {!protectRow && settings.year.protectedBy.length > 0 && (
            <span className={small}>
              Protected by {protectedText(settings.year.protectedBy)}
            </span>
          )}
        </>
      )}
    </span>
  );
}

export function VariantA({
  book,
  set,
  stack,
  protectRow = false,
}: VariantProps & { protectRow?: boolean }) {
  const [protecting, setProtecting] = useState<FakeType>();
  const [open, setOpen] = useState<FakeType>();
  const policy = stack.at(-1)!;
  const above = open && resolve(book, stack.slice(0, -1), open.id);
  const entry = open && book[policy.key][open.id];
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
                    onOpen={() => setOpen(type)}
                    cell={(layer, upTo) => (
                      <Cell
                        settings={resolve(book, upTo, type.id)?.settings}
                        here={book[layer.key][type.id] !== undefined}
                        protectRow={protectRow}
                      />
                    )}
                  />
                  {protectRow &&
                    resolve(book, stack, type.id)?.settings.counts ===
                      "year" && (
                      <Row
                        heading={
                          <span className="block pl-4 font-normal">
                            Protected days
                          </span>
                        }
                        stack={stack}
                        onOpen={() => setProtecting(type)}
                        cell={(layer, upTo) => (
                          <ProtectedCell
                            settings={resolve(book, upTo, type.id)?.settings}
                            here={book[layer.key][type.id] !== undefined}
                          />
                        )}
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
          onOpenChange={() => setOpen(undefined)}
          title={`${open.name} in ${policy.name}`}
          description={
            above
              ? `${above.from.name} gives: ${headline(above.settings)}. Setting it here replaces all of its settings.`
              : "Not offered by the layers above: setting it here adds it."
          }
        >
          <Settle
            type={open}
            initial={entry ?? above?.settings ?? fresh}
            above={above}
            close={() => setOpen(undefined)}
            save={(next) => set(policy.key, open.id, next)}
            protectRow={protectRow}
            handBack={entry && above && `Use ${above.from.name}’s`}
          />
        </FormDialog>
      )}
      {protecting && (
        <ProtectDialog
          type={protecting}
          book={book}
          set={set}
          stack={stack}
          close={() => setProtecting(undefined)}
        />
      )}
    </>
  );
}

/** What keeps a Type's days, a line for each protecting Type. */
function ProtectedCell({
  settings,
  here,
}: {
  settings?: Settings;
  here: boolean;
}) {
  if (settings?.counts !== "year") return <>–</>;
  const rules = settings.year.protectedBy;
  return (
    <span className={cn("block text-xs", !here && "text-muted-foreground/70")}>
      {rules.length === 0
        ? "None"
        : rules.map((rule) => (
            <span key={rule.typeId} className="block">
              {typeName(rule.typeId)}, {forText(rule.months)}
            </span>
          ))}
    </span>
  );
}

function ProtectDialog({
  type,
  book,
  set,
  stack,
  close,
}: VariantProps & { type: FakeType; close: () => void }) {
  const policy = stack.at(-1)!;
  const entry = book[policy.key][type.id];
  const above = resolve(book, stack.slice(0, -1), type.id);
  const note =
    above &&
    (entry
      ? `${type.name} is set in ${policy.name}. To use ${above.from.name}’s Protected days again, hand back all of its settings from its own cell.`
      : `Saving sets all of ${type.name}’s settings in ${policy.name}, copied from ${above.from.name}: later changes there won’t reach it.`);
  return (
    <FormDialog
      open
      onOpenChange={close}
      title={`${type.name}’s Protected days in ${policy.name}`}
      description={`${type.name} a Worker couldn’t take because they were off on one of these is kept beyond the most carried over, counted from the start of the next Leave year.`}
    >
      <ProtectForm
        own={type.id}
        initial={(entry ?? above?.settings)!}
        close={close}
        save={(next) => set(policy.key, type.id, next)}
        note={note}
      />
    </FormDialog>
  );
}

const ways = [
  ["no", "Doesn’t count", "No limit, nothing to keep count of"],
  ["year", "Per Leave year", "An Allowance that starts again each year"],
  ["arrival", "Per Arrival", "An Allowance for each birth or placement"],
] as const;

function Settle({
  type,
  initial,
  above,
  close,
  save,
  handBack,
  protectRow,
}: {
  protectRow: boolean;
  type: FakeType;
  initial: Settings;
  above: ReturnType<typeof resolve>;
  close: () => void;
  save: (next: Settings | undefined) => void;
  handBack: string | undefined;
}) {
  const [draft, setDraft] = useState(initial);
  const patch = (next: Partial<Settings>) => setDraft({ ...draft, ...next });
  const less =
    draft.counts === "arrival" && above?.settings.counts === "arrival"
      ? lessThan(draft.arrival, above.settings.arrival)
      : [];
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(draft);
        close();
      }}
    >
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-1">
        {!(protectRow && draft.counts === "arrival") && (
          <>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className={tickClass}
                checked={draft.approval}
                onChange={(event) => patch({ approval: event.target.checked })}
              />
              Needs approval in advance
            </label>
            <Field label="Backdating">
              <Pick
                label="Backdating"
                value={draft.backdating}
                options={[
                  ["none", "Not allowed"],
                  ["unlimited", "Allowed, with no limit"],
                ]}
                onChange={(backdating) => patch({ backdating })}
              />
            </Field>
          </>
        )}
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Counts</legend>
          {ways.map(([value, label, hint]) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="radio"
                name="counts"
                className={tickClass}
                checked={draft.counts === value}
                onChange={() => patch({ counts: value })}
              />
              {label}
              <span className="text-xs text-muted-foreground">{hint}</span>
            </label>
          ))}
        </fieldset>
        {draft.counts === "arrival" && (
          <ArrivalFields
            rule={draft.arrival}
            onChange={(arrival) => patch({ arrival })}
          />
        )}
        {draft.counts === "year" && (
          <YearFields
            protectRow={protectRow}
            own={type.id}
            rule={draft.year}
            onChange={(year) => patch({ year })}
          />
        )}
      </div>
      {less.length > 0 && above && (
        <p className="text-xs font-medium text-amber-700">
          Less than {above.from.name} gives: {less.join("; ")}. Allowed, but is
          it meant?
        </p>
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2 text-sm">{children}</div>
    </div>
  );
}

function Tick({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className={tickClass}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

function ArrivalFields({
  rule,
  onChange,
}: {
  rule: ArrivalRule;
  onChange: (rule: ArrivalRule) => void;
}) {
  const patch = (next: Partial<ArrivalRule>) => onChange({ ...rule, ...next });
  return (
    <>
      <Field label="Allowance">
        {rule.allowance !== null && (
          <Num
            label="Allowance"
            value={rule.allowance}
            step={rule.unit === "days" ? 0.5 : 1}
            onChange={(allowance) => patch({ allowance })}
          />
        )}
        <Pick
          label="Unit"
          value={rule.unit}
          options={[
            ["weeks", "weeks, every day counting"],
            ["days", "Working days"],
          ]}
          onChange={(unit) => patch({ unit })}
        />
      </Field>
      <Tick
        label="No limit but the Window"
        checked={rule.allowance === null}
        onChange={(none) =>
          patch({ allowance: none ? null : 12, several: null })
        }
      />
      {rule.allowance !== null && (
        <div className="flex h-9 items-center gap-2">
          <Tick
            label="A different Allowance for two or more children"
            checked={rule.several !== null}
            onChange={(on) => patch({ several: on ? rule.allowance : null })}
          />
          {rule.several !== null && (
            <Num
              label="Allowance for two or more children"
              value={rule.several}
              onChange={(several) => patch({ several })}
            />
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-6">
        <Field label="Window opens">
          <Num
            label="Weeks before"
            value={rule.opens}
            onChange={(opens) => patch({ opens })}
          />
          weeks before
        </Field>
        <Field label="Window closes">
          <Num
            label="Closes"
            min={1}
            value={rule.closes.n}
            onChange={(n) => patch({ closes: { ...rule.closes, n } })}
          />
          <Pick
            label="Closes in"
            value={rule.closes.of}
            options={spanUnits}
            onChange={(of) => patch({ closes: { ...rule.closes, of } })}
          />
          after
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        {exampleText(rule)} Days outside it are refused.
      </p>
      <div className="flex h-9 items-center gap-2">
        <Tick
          label="Warn past a number of Blocks"
          checked={rule.blocks !== null}
          onChange={(on) => patch({ blocks: on ? 1 : null })}
        />
        {rule.blocks !== null && (
          <Num
            label="Most Blocks"
            min={1}
            value={rule.blocks}
            onChange={(blocks) => patch({ blocks })}
          />
        )}
      </div>
    </>
  );
}

function YearFields({
  own,
  rule,
  onChange,
  protectRow,
}: {
  protectRow: boolean;
  own: string;
  rule: YearRule;
  onChange: (rule: YearRule) => void;
}) {
  const patch = (next: Partial<YearRule>) => onChange({ ...rule, ...next });
  const left = types.filter(
    ({ id }) =>
      id !== own && !rule.protectedBy.some(({ typeId }) => typeId === id),
  );
  return (
    <>
      <Field label="Allowance">
        <Num
          label="Allowance"
          step={0.5}
          value={rule.allowance}
          onChange={(allowance) => patch({ allowance })}
        />
        days a Leave year
      </Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">Carry-over</legend>
        <div className="flex h-9 items-center gap-2 text-sm">
          <Tick
            label="Unused days carry over"
            checked={rule.cap !== null}
            onChange={(on) => patch({ cap: on ? 5 : null, months: null })}
          />
          {rule.cap !== null && (
            <>
              , up to
              <Num
                label="Most days carried over"
                step={0.5}
                value={rule.cap}
                onChange={(cap) => patch({ cap })}
              />
              <Pick
                label="Carried days last"
                value={rule.months === null ? "never" : "3"}
                options={expiries.slice(0, 2)}
                onChange={(expiry) => patch({ months: monthsOf(expiry) })}
              />
            </>
          )}
        </div>
        <Tick
          label="A deficit carries over too"
          checked={rule.deficit}
          onChange={(deficit) => patch({ deficit })}
        />
        {!protectRow && (
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <p className="text-sm font-medium">Protected days</p>
            <p className="text-xs text-muted-foreground">
              Days a Worker couldn’t take because they were off are kept beyond
              the most carried over.
            </p>
            {rule.protectedBy.map((protect) => (
              <div
                key={protect.typeId}
                className="flex items-center gap-2 text-sm"
              >
                <span className="w-36">
                  {types.find(({ id }) => id === protect.typeId)?.name}
                </span>
                <Pick
                  label="Kept"
                  value={expiryOf(protect.months)}
                  options={expiries}
                  onChange={(expiry) =>
                    patch({
                      protectedBy: rule.protectedBy.map((p) =>
                        p === protect ? { ...p, months: monthsOf(expiry) } : p,
                      ),
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove"
                  onClick={() =>
                    patch({
                      protectedBy: rule.protectedBy.filter(
                        (p) => p !== protect,
                      ),
                    })
                  }
                >
                  <XMarkIcon className="size-4" />
                </Button>
              </div>
            ))}
            {left.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {left.map(({ id, name }) => (
                  <Button
                    key={id}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      patch({
                        protectedBy: [
                          ...rule.protectedBy,
                          { typeId: id, months: 12 },
                        ],
                      })
                    }
                  >
                    <PlusIcon className="size-4" />
                    {name}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
      </fieldset>
    </>
  );
}
