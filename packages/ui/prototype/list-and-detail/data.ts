// PROTOTYPE, throwaway (#1632). Made-up records in the shapes the three Apps list.
import { BriefcaseIcon, CalendarDaysIcon, UsersIcon } from "@heroicons/react/20/solid";
export type Tone = "neutral" | "progress" | "success" | "warning" | "critical";
export interface Item { id: string; title: string; country?: string; lines: string[]; badges: [string, Tone][]; group?: string; archived?: boolean; date?: string; fields: Record<string, string | boolean>; details: [string, string][] }
export type Filter = { key: string; label: string } & ({ kind: "select"; all: string; options: string[] } | { kind: "check" } | { kind: "dates" });
export interface Page { key: string; app: string; sections?: string[]; action?: string; one: string; many: string; placeholder: string; views: { label: string; options: string[] }[]; filters: Filter[]; items: Item[]; size: number; tabs: string[]; nothing: string; Icon: typeof UsersIcon }

const accounts = ["Brightside Foods", "Halden Energy", "Iberia Retail", "Kestrel Labs", "Northwind Travel"];
const countries = [["GB", "United Kingdom"], ["ES", "Spain"], ["BR", "Brazil"], ["JP", "Japan"], ["DE", "Germany"]] as const;
const at = <T,>(list: readonly T[], i: number) => list[i % list.length]!;

const accountNames = [...accounts, "Oakfield Care", "Palomar Studios", "Quayside Shipping", "Redwood Clinics", "Solent Marine", "Tamar Textiles", "Umbra Lighting", "Verity Insurance", "Westgate Hotels"];
const accountItems: Item[] = accountNames.map((title, i) => {
  const [code, country] = at(countries, i);
  const plan = at(["Enterprise", "Growth", "Starter"], i), status = at(["Active", "Active", "Onboarding"], i);
  return { id: `a${i}`, title, country: code, lines: [status], badges: [[plan, "neutral"]], archived: i > 11, fields: {}, details: [["Status", status], ["Plan", plan], ["Country", country], ["Owner", `owner@${title.split(" ")[0]!.toLowerCase()}.example`]] };
});

const statuses: [string, Tone][] = [["In progress", "progress"], ["Not started", "neutral"], ["Blocked", "critical"], ["In progress", "progress"], ["Completed", "success"]];
const teams = ["EMEA Payroll", "Americas Payroll", "APAC Payroll"], providers = ["Iberia Payroll", "Payline", "Nómina Sur"];
const cycles = ["Regular", "Bonus", "Off-cycle"], milestones = ["Cut-off", "Gross to net", "Approval", "Payment file"];
const runItems: Item[] = Array.from({ length: 26 }, (_, i) => {
  const [, country] = at(countries, i);
  const account = at(accounts, i * 3 + 1), entity = `${account.split(" ")[0]} ${country}`, status = at(statuses, i);
  const overdue = i % 6 === 2, cycle = i % 7 === 3 ? "Bonus" : i % 11 === 5 ? "Off-cycle" : "Regular", day = 5 + ((i * 5) % 26);
  const team = at(teams, i), provider = at(providers, i + 1), milestone = at(milestones, i);
  return { id: `r${i}`, title: `${country} ${at(["Monthly", "Weekly", "Fortnightly"], i)} · ${entity}`, date: `2027-01-${String(day).padStart(2, "0")}`,
    lines: [`${cycle} · Pay date ${day} Jan 2027`, ...(status[0] === "Completed" ? [] : [`Next: ${milestone}, ${Math.max(1, day - 3)} Jan 2027 · ${at([provider, team, account], i)}`])],
    badges: [status, ...(overdue ? ([["Overdue", "critical"]] as [string, Tone][]) : [])], archived: i > 23,
    fields: { account, entity, team, provider, cycle, status: status[0], overdue },
    details: [["Account", account], ["Legal Entity", entity], ["Payroll team", team], ["Payroll provider", provider], ["Pay date", `${day} Jan 2027`]] };
});

const people = ["Amelia Hart", "Bruno Tavares", "Carmen Ruiz", "Daichi Mori", "Elif Kaya", "Farah Nasser", "George Lim", "Hanna Vogel", "Isla Byrne", "João Prado", "Keiko Abe", "Liam O’Connor", "Marta Gil", "Noor Rahman", "Otto Brandt", "Priya Shah"];
const teamItems: Item[] = people.map((title, i) => {
  const [code, country] = at(countries, i * 2);
  const decide = i % 5 === 1 ? 2 : 0, missing = i % 4 === 2 ? 3 : 0, group = i > 13 ? "Unallocated" : accounts[Math.floor(i / 4)]!, role = at(["Engineer", "Store manager", "Analyst", "Driver"], i);
  return { id: `t${i}`, title, country: code, group, archived: i === 15, lines: [`${role} · ${country}`, `${12 + (i % 9)} days of Annual leave left`],
    badges: [...(i % 6 === 0 ? [["Off today", "neutral"]] : []), ...(decide ? [[`${decide} to decide`, "warning"]] : []), ...(missing ? [[`${missing} missing`, "warning"]] : [])] as [string, Tone][],
    fields: { account: group, decide: decide > 0, missing: missing > 0 }, details: [["Role", role], ["Account", group], ["Country", country]] };
});
const uniq = (key: string, items: Item[]) => [...new Set(items.map((i) => String(i.fields[key])))].sort();

export const pages: Page[] = [
  { key: "accounts", app: "Account", action: "Add Account", one: "Account", many: "Accounts", placeholder: "Name or Owner email", views: [], filters: [], items: accountItems, size: 8, tabs: ["Profile", "Contacts", "Notes", "Changes"], nothing: "Add one to see it here.", Icon: BriefcaseIcon },
  { key: "runs", app: "Track", sections: ["Pay runs", "Pay groups"], one: "Pay run", many: "Pay runs", placeholder: "Pay group or Legal Entity",
    views: [{ label: "Pay runs shown as", options: ["Progress", "List"] }, { label: "Pay runs view", options: ["Active", "Historical"] }],
    filters: [
      { key: "account", label: "Account", kind: "select", all: "All Accounts", options: uniq("account", runItems) },
      { key: "entity", label: "Legal Entity", kind: "select", all: "All Legal Entities", options: uniq("entity", runItems) },
      { key: "team", label: "Payroll team", kind: "select", all: "All Payroll teams", options: teams },
      { key: "provider", label: "Payroll provider", kind: "select", all: "All Payroll providers", options: providers },
      { key: "cycle", label: "Cycle", kind: "select", all: "All Cycles", options: cycles },
      { key: "status", label: "Status", kind: "select", all: "All Statuses", options: ["Not started", "In progress", "Blocked", "Completed"] },
      { key: "dates", label: "Pay date", kind: "dates" },
      { key: "overdue", label: "Overdue only", kind: "check" } ],
    items: runItems, size: 6, tabs: ["Milestones", "Notes", "Changes"], nothing: "A Pay run shows here once its Schedule is Live.", Icon: CalendarDaysIcon },
  { key: "team", app: "Time", sections: ["My time", "Team", "Policies"], one: "Worker", many: "Workers", placeholder: "Name, role or Account",
    views: [{ label: "Team’s lists", options: ["Workers", "Requests (6)"] }],
    filters: [
      { key: "account", label: "Account", kind: "select", all: "All Accounts", options: uniq("account", teamItems) },
      { key: "decide", label: "Something to decide", kind: "check" },
      { key: "missing", label: "Missing days", kind: "check" } ],
    items: teamItems, size: 8, tabs: ["Time off", "Timesheet", "Entitlements"], nothing: "Workers whose time you manage show here.", Icon: UsersIcon },
];
