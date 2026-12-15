/**
 * PROTOTYPE (#802), variant C, "A table per way of counting": the grid
 * turns on its side. Each way a Type counts has its own table of this
 * Policy, a column per setting, edited in place, with what the layer above
 * gives under each value that differs; what protects what is a matrix.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";

import { Num, Pick } from "./fields";
import {
  amountText,
  blocksText,
  carryText,
  fresh,
  opensText,
  resolve,
  spanText,
  types,
  type ArrivalRule,
  type Counts,
  type FakeType,
  type Settings,
  type VariantProps,
} from "./model";
import { expiries, expiryOf, monthsOf, spanUnits } from "./options";

const head =
  "border-b px-2 py-2 text-left text-xs font-medium text-muted-foreground";
const box = "border-b px-2 py-2 align-top";

function Section({
  title,
  note,
  heads,
  children,
}: {
  title: string;
  note: string;
  heads: string[];
  children: ReactNode;
}) {
  return (
    <section className="overflow-x-auto">
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="text-xs text-muted-foreground">{note}</p>
      <table className="w-full max-w-5xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            {heads.map((text) => (
              <th key={text} className={head}>
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

/** What the layer above gives, under a value that differs from it. */
function Was({ here, above }: { here: string; above: string | undefined }) {
  return above !== undefined && above !== here ? (
    <span className="mt-1 block text-xs text-amber-700">above: {above}</span>
  ) : null;
}

export function VariantC({ book, set, stack }: VariantProps) {
  const policy = stack.at(-1)!;
  const rows = types.map((type) => {
    const above = resolve(book, stack.slice(0, -1), type.id);
    const entry = book[policy.key][type.id];
    return { type, above, entry, settings: entry ?? above?.settings };
  });
  const by = (counts: Counts) =>
    rows.filter(({ settings }) => settings?.counts === counts);
  const put = (type: FakeType, settings: Settings) =>
    set(policy.key, type.id, settings);
  const name = ({ type, above, entry, settings }: (typeof rows)[number]) => (
    <td className={cn(box, "w-56")}>
      <span className={cn("block", entry && "font-medium")}>{type.name}</span>
      <span className="mt-1 flex items-center gap-1">
        <Pick<Counts>
          label={`How ${type.name} counts`}
          className="h-7 text-xs"
          value={settings?.counts ?? "no"}
          options={[
            ["no", "Doesn’t count"],
            ["year", "Per Leave year"],
            ["arrival", "Per Arrival"],
          ]}
          onChange={(counts) => put(type, { ...(settings ?? fresh), counts })}
        />
        {entry && above ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => set(policy.key, type.id, undefined)}
          >
            Use {above.from.name}’s
          </Button>
        ) : (
          above && (
            <span className="text-xs text-muted-foreground">
              from {above.from.name}
            </span>
          )
        )}
      </span>
    </td>
  );
  const years = by("year");
  return (
    <div className="flex flex-col gap-8">
      <Section
        title="For an Arrival"
        note="Limited for each birth or placement, however many Leave years it runs across."
        heads={[
          "Type",
          "Allowance",
          "Two or more",
          "Opens",
          "Closes",
          "Most Blocks",
        ]}
      >
        {by("arrival").map((row) => {
          const settings = row.settings!;
          const rule = settings.arrival;
          const was =
            row.entry && row.above?.settings.counts === "arrival"
              ? row.above.settings.arrival
              : undefined;
          const patch = (next: Partial<ArrivalRule>) =>
            put(row.type, { ...settings, arrival: { ...rule, ...next } });
          const tone = cn(box, !row.entry && "opacity-60");
          return (
            <tr key={row.type.id}>
              {name(row)}
              <td className={tone}>
                <span className="flex gap-1">
                  {rule.allowance !== null && (
                    <Num
                      label="Allowance"
                      className="w-16"
                      value={rule.allowance}
                      onChange={(allowance) => patch({ allowance })}
                    />
                  )}
                  <Pick
                    label="Unit"
                    value={rule.allowance === null ? "none" : rule.unit}
                    options={[
                      ["weeks", "weeks"],
                      ["days", "days"],
                      ["none", "no limit"],
                    ]}
                    onChange={(unit) =>
                      patch(
                        unit === "none"
                          ? { allowance: null, several: null }
                          : { unit, allowance: rule.allowance ?? 12 },
                      )
                    }
                  />
                </span>
                <Was here={amountText(rule)} above={was && amountText(was)} />
              </td>
              <td className={tone}>
                {rule.allowance !== null && (
                  <Num
                    label="Two or more"
                    className="w-16"
                    value={rule.several ?? NaN}
                    onChange={(several) =>
                      patch({ several: Number.isNaN(several) ? null : several })
                    }
                  />
                )}
              </td>
              <td className={tone}>
                <span className="flex items-center gap-1">
                  <Num
                    label="Opens"
                    className="w-16"
                    value={rule.opens}
                    onChange={(opens) => patch({ opens })}
                  />
                  wks before
                </span>
                <Was here={opensText(rule)} above={was && opensText(was)} />
              </td>
              <td className={tone}>
                <span className="flex gap-1">
                  <Num
                    label="Closes"
                    className="w-16"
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
                </span>
                <Was
                  here={spanText(rule.closes)}
                  above={was && spanText(was.closes)}
                />
              </td>
              <td className={tone}>
                <Num
                  label="Most Blocks"
                  className="w-16"
                  min={1}
                  value={rule.blocks ?? NaN}
                  onChange={(blocks) =>
                    patch({ blocks: Number.isNaN(blocks) ? null : blocks })
                  }
                />
                <Was here={blocksText(rule)} above={was && blocksText(was)} />
              </td>
            </tr>
          );
        })}
      </Section>
      <Section
        title="Each Leave year"
        note="Starts again every Leave year."
        heads={["Type", "Allowance", "Carry-over"]}
      >
        {years.map((row) => {
          const settings = row.settings!;
          return (
            <tr key={row.type.id}>
              {name(row)}
              <td className={box}>
                <Num
                  label="Allowance"
                  className="w-16"
                  value={settings.year.allowance}
                  onChange={(allowance) =>
                    put(row.type, {
                      ...settings,
                      year: { ...settings.year, allowance },
                    })
                  }
                />{" "}
                days
              </td>
              <td className={box}>{carryText(settings.year)}</td>
            </tr>
          );
        })}
      </Section>
      <Section
        title="Protected days"
        note="A Worker off on one of these keeps the days they couldn’t take, beyond the most carried over."
        heads={[
          "While off on",
          ...years.map(({ type }) => `${type.name} is kept`),
        ]}
      >
        {rows
          .filter(({ settings }) => settings)
          .map(({ type }) => (
            <tr key={type.id}>
              <td className={box}>{type.name}</td>
              {years.map((carrying) => {
                const settings = carrying.settings!;
                const rules = settings.year.protectedBy;
                const rule = rules.find(({ typeId }) => typeId === type.id);
                if (carrying.type.id === type.id) {
                  return (
                    <td key={type.id} className={box}>
                      –
                    </td>
                  );
                }
                return (
                  <td key={carrying.type.id} className={box}>
                    <Pick
                      label={`${carrying.type.name} kept while off on ${type.name}`}
                      value={rule ? expiryOf(rule.months) : "no"}
                      options={[["no", "not kept"], ...expiries]}
                      onChange={(value) => {
                        const others = rules.filter((r) => r !== rule);
                        put(carrying.type, {
                          ...settings,
                          year: {
                            ...settings.year,
                            protectedBy:
                              value === "no"
                                ? others
                                : [
                                    ...others,
                                    {
                                      typeId: type.id,
                                      months: monthsOf(value),
                                    },
                                  ],
                          },
                        });
                      }}
                    />
                    {!carrying.entry && rule && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        from {carrying.above?.from.name}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
      </Section>
      <Section
        title="Doesn’t count"
        note="No limit, nothing to keep count of."
        heads={["Type"]}
      >
        {[...by("no"), ...rows.filter(({ settings }) => !settings)].map(
          (row) => (
            <tr key={row.type.id}>{name(row)}</tr>
          ),
        )}
      </Section>
    </div>
  );
}
