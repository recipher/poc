// PROTOTYPE, throwaway (#1632): the state and small parts the three layouts share. The layouts themselves share nothing.
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Flag } from "@poc/ui/components/flag";
import { RecordHeader } from "@poc/ui/components/record-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@poc/ui/components/select";
import { TabBar } from "@poc/ui/components/tab-bar";
import { type ReactNode, useState } from "react";
import type { Filter, Item, Page, Tone } from "./data.ts";

export type State = "list" | "record" | "no-match" | "nothing" | "failed" | "not-found";
export type Values = Record<string, string | boolean | undefined>;
export const link = "cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

export function useList(page: Page, state: State) {
  const [query, setQuery] = useState(state === "no-match" ? "zebra" : "");
  const [values, setValues] = useState<Values>(state === "no-match" && page.filters.length ? { account: page.filters[0]!.kind === "select" ? page.filters[0]!.options[0] : undefined } : {});
  const [archived, setArchived] = useState(false);
  const [views, setViews] = useState(page.views.map((v) => (v.options.includes("List") ? "List" : v.options[0]!)));
  const [at, setAt] = useState(1);
  const [chosen, setChosen] = useState<string | undefined>(state === "record" ? page.items[2]!.id : state === "not-found" ? "gone" : undefined);
  const all = state === "nothing" || state === "failed" ? [] : page.items;
  const found = all.filter((i) => !!i.archived === archived
    && `${i.title} ${i.lines.join(" ")} ${i.group ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())
    && page.filters.every((f) => f.kind === "dates" ? (!values.from || i.date! >= values.from) && (!values.to || i.date! <= values.to) : !values[f.key] || i.fields[f.key] === values[f.key]));
  const set = (change: Values) => { setValues((v) => ({ ...v, ...change })); setAt(1); };
  const active = page.filters.flatMap((f): { key: string; label: string; clear: () => void }[] => {
    if (f.kind === "dates") return values.from || values.to ? [{ key: f.key, label: `Paid ${[values.from && `from ${day(values.from)}`, values.to && `to ${day(values.to)}`].filter(Boolean).join(" ")}`, clear: () => set({ from: undefined, to: undefined }) }] : [];
    return values[f.key] ? [{ key: f.key, label: f.kind === "check" ? f.label : String(values[f.key]), clear: () => set({ [f.key]: undefined }) }] : [];
  });
  return { page, state, query, values, archived, views, at, chosen, found, active, set, setAt, setChosen,
    record: page.items.find((i) => i.id === chosen), pages: Math.max(1, Math.ceil(found.length / page.size)),
    search: (q: string) => { setQuery(q); setAt(1); },
    setArchived: (on: boolean) => { setArchived(on); setAt(1); },
    setView: (n: number, to: string) => setViews((v) => v.map((x, i) => (i === n ? to : x))),
    clear: () => { setQuery(""); setValues({}); setAt(1); } };
}
export type List = ReturnType<typeof useList>;
const day = (iso: string | boolean) => `${Number(String(iso).slice(8))} ${new Date(`${iso}T00:00Z`).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;

export const Status = ({ tone, children }: { tone: Tone; children: ReactNode }) =>
  <Badge variant="outline" style={tone === "neutral" ? undefined : { background: `var(--${tone}-fill)`, color: `var(--${tone}-text)`, borderColor: "transparent" }}>{children}</Badge>;
export const Badges = ({ item }: { item: Item }) => <>{item.badges.map(([label, tone]) => <Status key={label} tone={tone}>{label}</Status>)}{item.archived && <Status tone="neutral">Archived</Status>}</>;
export const ItemFlag = ({ item }: { item: Item }) => item.country ? <Flag country={item.country as never} className="h-4 w-auto shrink-0" /> : null;

export function groups(items: Item[]) {
  const out: { name?: string; items: Item[] }[] = [];
  for (const item of items) { if (!out.length || out.at(-1)!.name !== item.group) out.push({ name: item.group, items: [] }); out.at(-1)!.items.push(item); }
  return out;
}

export function FilterSelect({ filter, list, size }: { filter: Extract<Filter, { kind: "select" }>; list: List; size?: "sm" }) {
  return (
    <Select value={String(list.values[filter.key] ?? "all")} onValueChange={(v) => list.set({ [filter.key]: v === "all" ? undefined : v })}>
      <SelectTrigger aria-label={filter.label} size={size} className="w-full min-w-0"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">{filter.all}</SelectItem>{filter.options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
    </Select>
  );
}
export const Dates = ({ list }: { list: List }) => (
  <div className="grid grid-cols-2 gap-2">
    <DatePicker name="from" aria-label="Pay date from" placeholder="Paid from" value={String(list.values.from ?? "")} onValueChange={(d) => list.set({ from: d || undefined })} className="h-8 min-w-0" />
    <DatePicker name="to" aria-label="Pay date to" placeholder="Paid to" value={String(list.values.to ?? "")} onValueChange={(d) => list.set({ to: d || undefined })} className="h-8 min-w-0" />
  </div>
);

/** The record itself isn't in question, so every layout shows the same one. */
export function Record({ list, back }: { list: List; back?: ReactNode }) {
  const [tab, setTab] = useState(0);
  const { page, record } = list;
  if (!record) return null;
  return (
    <div className="flex flex-col gap-6">
      <RecordHeader back={back} title={record.title} badges={<Badges item={record} />} actions={<Button size="sm" variant="outline">Edit</Button>} details={record.details.map(([label, value]) => ({ label, value }))} />
      <TabBar label={`${page.one} sections`} tabs={page.tabs.map((label, i) => ({ label, href: String(i), current: i === tab }))}
        renderLink={({ href, ...props }) => <a href="#" {...props} onClick={(e) => { e.preventDefault(); setTab(Number(href)); }} />} />
      <div aria-hidden className="flex flex-col gap-3">{[80, 64, 72, 48].map((w) => <div key={w} className="h-4 rounded bg-muted" style={{ width: `${w}%` }} />)}</div>
    </div>
  );
}
