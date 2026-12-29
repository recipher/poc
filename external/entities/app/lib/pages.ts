import { shellPath } from "@poc/frame/shell";

import { schedulesPath } from "./schedule-search.ts";
import { legalEntitiesPath } from "./search.ts";

/**
 * Entities' slug in the Shell, and its own entry in the navigation. It's an
 * External App, admitted into `@poc/chrome`'s `apps` (ADR 0023).
 */
export const slug = "entities";

/** A page of an App, as a `ShellLink` takes it: the App's slug and the path in it. */
interface AppPage {
  app: string;
  to: string;
}

/** The Shell path of `page`, as a Tool's link gives it. */
const linkTo = ({ app, to }: AppPage) =>
  shellPath(app, { path: to, search: "", hash: "" });

/** A Legal Entity's page, as a Tool's link. */
export const legalEntityLink = (id: string) =>
  linkTo({ app: slug, to: `${legalEntitiesPath}/${id}` });

/** A Pay group's page, under Schedules, as a Tool's link. */
export const payGroupLink = (id: string) =>
  linkTo({ app: slug, to: `${schedulesPath}/${id}` });

/**
 * An Account's Legal Entities tab in the Account App, where a Legal
 * Entity's page links whom it belongs to.
 */
export const accountLegalEntitiesPage = (id: string): AppPage => ({
  app: "account",
  to: `/accounts/${id}/legal-entities`,
});

/** {@link accountLegalEntitiesPage}, as a Tool's link. */
export const accountLegalEntitiesLink = (id: string) =>
  linkTo(accountLegalEntitiesPage(id));

/** A Worker's page in the Worker App, where the Workers tab links them. */
export const workerPage = (id: string): AppPage => ({
  app: "worker",
  to: `/workers/${id}`,
});

/** {@link workerPage}, as a Tool's link. */
export const workerLink = (id: string) => linkTo(workerPage(id));
