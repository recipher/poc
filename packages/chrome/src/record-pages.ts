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

export interface AppPage {
  app: AppSlug;
  to: string;
}

const page = (app: AppSlug, path: string, search?: Record<string, string>) => {
  const query = search ? `?${new URLSearchParams(search)}` : "";
  return { app, to: `${path}${query}` } satisfies AppPage;
};

const segment = encodeURIComponent;

export const workersPage: AppPage = page("worker", "/");

export const workerPage = (id: string): AppPage =>
  page("worker", `/workers/${segment(id)}`);

export const workerChangesPage = (id: string): AppPage =>
  page("worker", `/workers/${segment(id)}/changes`);

export const newWorkerPage = ({ account }: { account: string }): AppPage =>
  page("worker", "/workers/new", { account });

export const accountsPage: AppPage = page("account", "/");

export const accountPage = (id: string): AppPage =>
  page("account", `/accounts/${segment(id)}`);

export const accountChangesPage = (id: string): AppPage =>
  page("account", `/accounts/${segment(id)}/changes`);

export const accountLegalEntitiesPage = (id: string): AppPage =>
  page("account", `/accounts/${segment(id)}/legal-entities`);

export const legalEntityPage = (
  id: string,
  { belongsTo }: { belongsTo?: string } = {},
): AppPage =>
  page(
    "entities",
    `/entities/${segment(id)}`,
    belongsTo === undefined ? undefined : { "belongs-to": belongsTo },
  );

export const newLegalEntityPage = ({
  belongsTo,
}: {
  belongsTo: string;
}): AppPage => page("entities", "/entities/new", { "belongs-to": belongsTo });

export const payGroupPage = (id: string): AppPage =>
  page("entities", `/schedules/${segment(id)}`);

export const bulkGenerationPage = (id: string): AppPage =>
  page("entities", `/schedules/bulk-generations/${segment(id)}`);

export const operationsTeamMembersPage = (id: string): AppPage =>
  page("entities", `/teams/${segment(id)}/members`);

export const payrollProviderPage = (id: string): AppPage =>
  page("entities", `/providers/${segment(id)}`);

export const payrollProviderMembersPage = (id: string): AppPage =>
  page("entities", `/providers/${segment(id)}/members`);

export const payrollProviderOverseasBasisPage = (id: string): AppPage =>
  page("entities", `/providers/${segment(id)}/overseas-basis`);

export const payRunPage = (id: string): AppPage =>
  page("track", `/pay-runs/${segment(id)}`);

/**
 * The Pay run of a Schedule, in Track, by the Schedule's id, for an App
 * that knows the Schedule but not Track's own id for its Pay run: Track
 * opens that Pay run's page.
 */
export const scheduledPayRunPage = (scheduleId: string): AppPage =>
  page("track", `/schedules/${segment(scheduleId)}`);

export const trackPayGroupPage = (id: string): AppPage =>
  page("track", `/pay-groups/${segment(id)}`);

export const transferPage = (id: string): AppPage =>
  page("files", `/transfers/${segment(id)}`);

export const fileRequestPage = (id: string): AppPage =>
  page("files", `/requests/${segment(id)}`);

export const filesToDoPage: AppPage = page("files", "/");

export const yourFilesPage: AppPage = page("files", "/your-files");

export function pageLink({ app, to }: AppPage): string {
  const at = to.indexOf("?");
  return at === -1
    ? shellPath(app, { path: to, search: "", hash: "" })
    : shellPath(app, { path: to.slice(0, at), search: to.slice(at), hash: "" });
}
