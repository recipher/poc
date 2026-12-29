import { shellPath } from "@poc/frame/shell";

import type { AppSlug } from "./apps";

/**
 * The addresses of the record pages one App links to in another (ADR 0095):
 * each App's slug and the path within it, held here beside `apps`, as
 * the App's own entry in the registry. The App that serves a page owns its
 * line: it changes it here when it moves the route, and every App that links
 * to the page follows, the External Apps at their next re-vendoring. A page
 * only its own App links to stays in that App.
 */

/** A page in an App, as `ShellLink` takes it: the App's slug and the path within it, with any search. */
export interface AppPage {
  app: AppSlug;
  to: string;
}

const page = (app: AppSlug, path: string, search?: Record<string, string>) => {
  const query = search ? `?${new URLSearchParams(search)}` : "";
  return { app, to: `${path}${query}` } satisfies AppPage;
};

const segment = encodeURIComponent;

/** Where Worker opens: its list of Workers. */
export const workersPage: AppPage = page("worker", "/");

/** A Worker's page, in Worker. */
export const workerPage = (id: string): AppPage =>
  page("worker", `/workers/${segment(id)}`);

/** A Worker's Changes tab, in Worker. */
export const workerChangesPage = (id: string): AppPage =>
  page("worker", `/workers/${segment(id)}/changes`);

/** Worker's new Worker form, with the Account `account` filled in. */
export const newWorkerPage = ({ account }: { account: string }): AppPage =>
  page("worker", "/workers/new", { account });

/** Where Account opens: its list of Accounts. */
export const accountsPage: AppPage = page("account", "/");

/** An Account's page, in Account. */
export const accountPage = (id: string): AppPage =>
  page("account", `/accounts/${segment(id)}`);

/** An Account's Changes tab, in Account. */
export const accountChangesPage = (id: string): AppPage =>
  page("account", `/accounts/${segment(id)}/changes`);

/** An Account's Legal Entities tab, in Account. */
export const accountLegalEntitiesPage = (id: string): AppPage =>
  page("account", `/accounts/${segment(id)}/legal-entities`);

/**
 * A Legal Entity's page, in Entities. Given `belongsTo`, the Account or
 * Payroll provider it was opened from, which its page links back to.
 */
export const legalEntityPage = (
  id: string,
  { belongsTo }: { belongsTo?: string } = {},
): AppPage =>
  page(
    "entities",
    `/entities/${segment(id)}`,
    belongsTo === undefined ? undefined : { "belongs-to": belongsTo },
  );

/** Entities' new Legal Entity form, belonging to `belongsTo`. */
export const newLegalEntityPage = ({
  belongsTo,
}: {
  belongsTo: string;
}): AppPage => page("entities", "/entities/new", { "belongs-to": belongsTo });

/** A Pay group's page, in Entities: its Schedule. */
export const payGroupPage = (id: string): AppPage =>
  page("entities", `/schedules/${segment(id)}`);

/** An Operations team's Members tab, in Entities. */
export const operationsTeamMembersPage = (id: string): AppPage =>
  page("entities", `/teams/${segment(id)}/members`);

/** A Payroll provider's page, in Entities. */
export const payrollProviderPage = (id: string): AppPage =>
  page("entities", `/providers/${segment(id)}`);

/** A Payroll provider's Members tab, in Entities, for Administrators alone. */
export const payrollProviderMembersPage = (id: string): AppPage =>
  page("entities", `/providers/${segment(id)}/members`);

/** A Payroll provider's Overseas basis tab, in Entities, for Administrators alone. */
export const payrollProviderOverseasBasisPage = (id: string): AppPage =>
  page("entities", `/providers/${segment(id)}/overseas-basis`);

/** A Pay run's page, in Track: its Milestones. */
export const payRunPage = (id: string): AppPage =>
  page("track", `/pay-runs/${segment(id)}`);

/**
 * The Pay run of a Schedule, in Track, by the Schedule's id, for an App
 * that knows the Schedule but not Track's own id for its Pay run: Track
 * opens that Pay run's page.
 */
export const scheduledPayRunPage = (scheduleId: string): AppPage =>
  page("track", `/schedules/${segment(scheduleId)}`);

/** A Pay group's page, in Track: its Pay runs. */
export const trackPayGroupPage = (id: string): AppPage =>
  page("track", `/pay-groups/${segment(id)}`);

/** A Transfer's page, in Files, for our staff alone. */
export const transferPage = (id: string): AppPage =>
  page("files", `/transfers/${segment(id)}`);

/** A File request's page, in Files, for our staff alone. */
export const fileRequestPage = (id: string): AppPage =>
  page("files", `/requests/${segment(id)}`);

/** Where Files opens for our staff: their To do. */
export const filesToDoPage: AppPage = page("files", "/");

/** A Counterparty's one page, in Files. */
export const yourFilesPage: AppPage = page("files", "/your-files");

/**
 * The link a Tool gives for `page`: its Shell path, the address a page's
 * `ShellLink` to it opens. Only for a record the User may open.
 */
export function pageLink({ app, to }: AppPage): string {
  const at = to.indexOf("?");
  return at === -1
    ? shellPath(app, { path: to, search: "", hash: "" })
    : shellPath(app, { path: to.slice(0, at), search: to.slice(at), hash: "" });
}
