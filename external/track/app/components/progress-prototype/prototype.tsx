// PROTOTYPE, never merge to main: `model.ts` says what it asks.
import { useSearchParams } from "react-router";

import { todayUtc } from "../../lib/pay-runs";
import { NoPayRuns } from "../no-pay-runs";
import { progressOf, type ProtoRunInput } from "./model";
import { type SampleId, samples } from "./sample";
import { type BarOption, PrototypeBar } from "./shared";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { id: "A", label: "Tracker", View: VariantA },
  { id: "B", label: "Timeline", View: VariantB },
  { id: "C", label: "Board", View: VariantC },
];

/** `live` is Track's own data, or `null` in the harness, which has none. */
export function ProgressPrototype({ live }: { live: ProtoRunInput[] | null }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get("variant")?.toUpperCase();
  const variant = variants.find(({ id }) => id === asked) ?? variants[0]!;
  const askedData = params.get("data") ?? "";
  const sample = Object.hasOwn(samples, askedData)
    ? (askedData as SampleId)
    : live
      ? null
      : "busy";
  const set = (changes: Record<string, string | null>) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  const today = todayUtc();
  const inputs = sample ? samples[sample].of(today) : (live ?? []);
  const { accounts } = progressOf(inputs, today, null);
  const accountId =
    accounts.find(({ id }) => id === params.get("account"))?.id ?? null;
  const data = {
    ...progressOf(inputs, today, accountId),
    accounts: accountId ? [] : accounts,
  };

  const dataOptions: BarOption[] = [
    ...(live ? [{ id: "live", label: "Live data" }] : []),
    ...Object.entries(samples).map(([id, { label }]) => ({ id, label })),
  ];

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-6 px-6 pt-6 pb-24">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div
          role="group"
          aria-label="Pay runs view"
          className="flex w-fit gap-1 rounded-md bg-muted p-1"
        >
          <span
            aria-current="page"
            className="rounded-sm bg-background px-3 py-1 font-medium"
          >
            Progress
          </span>
          <button
            type="button"
            onClick={() => set({ variant: null })}
            className="rounded-sm px-3 py-1 text-muted-foreground"
          >
            List
          </button>
        </div>
        {accounts.length > 1 && (
          <select
            aria-label="Account"
            value={accountId ?? ""}
            onChange={(event) => set({ account: event.target.value || null })}
            className="h-9 rounded-md border bg-background px-2"
          >
            <option value="">Account: All</option>
            {accounts.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>
      {data.runs.length > 0 ? (
        <variant.View key={sample ?? "live"} data={data} />
      ) : data.later > 0 ? (
        <p>No pay runs are under way or starting soon.</p>
      ) : (
        <NoPayRuns />
      )}
      {data.later > 0 && (
        <p className="text-sm text-muted-foreground">
          {data.later} more {data.later === 1 ? "is" : "are"} planned further
          ahead. See them in the list.
        </p>
      )}
      <PrototypeBar
        variants={variants}
        current={variant.id}
        onVariant={(id) => set({ variant: id })}
        data={sample ?? "live"}
        onData={(id) => set({ data: id === "live" ? null : id, account: null })}
        dataOptions={dataOptions}
      />
    </main>
  );
}
