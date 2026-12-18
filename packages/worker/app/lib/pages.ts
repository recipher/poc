import { shellPath } from "@poc/frame/shell";

/** This App's slug in the Shell, and its own entry in the navigation. */
export const slug = "worker";

/** A page in an App, as `ShellLink` takes it: the App's slug and the path within it. */
export interface AppPage {
  app: string;
  to: string;
}

/** A Worker's page, in this App. */
export const workerPage = (id: string): AppPage => ({
  app: slug,
  to: `/workers/${id}`,
});

/** An Account's page, in Account. */
export const accountPage = (id: string): AppPage => ({
  app: "account",
  to: `/accounts/${id}`,
});

/** A Pay group's page, in Entities: its Schedule. */
export const payGroupPage = (id: string): AppPage => ({
  app: "entities",
  to: `/schedules/${id}`,
});

/** A Legal Entity's page, in Entities. */
export const legalEntityPage = (id: string): AppPage => ({
  app: "entities",
  to: `/entities/${id}`,
});

/**
 * The link a Tool gives for `page`: its Shell path, the address a page's
 * `ShellLink` to it opens. Only for a record the User may open.
 */
export const toolLink = ({ app, to }: AppPage): string =>
  shellPath(app, { path: to, search: "", hash: "" });
