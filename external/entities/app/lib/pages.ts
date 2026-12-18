import { shellPath } from "@poc/frame/shell";

/**
 * Entities' slug in the Shell, and its own entry in the navigation. It's an
 * External App, admitted into `@poc/chrome`'s `apps` (ADR 0023).
 */
export const slug = "entities";

/** The Shell path of `path` in the App `app`, as a Tool's link gives it. */
const linkTo = (app: string, path: string) =>
  shellPath(app, { path, search: "", hash: "" });

/** A Legal Entity's page, as a Tool's link. */
export const legalEntityLink = (id: string) => linkTo(slug, `/entities/${id}`);

/** A Pay group's page, under Schedules, as a Tool's link. */
export const payGroupLink = (id: string) => linkTo(slug, `/schedules/${id}`);

/**
 * An Account's Legal Entities tab in the Account App, where a Legal
 * Entity's page links whom it belongs to, as a Tool's link.
 */
export const accountLegalEntitiesLink = (id: string) =>
  linkTo("account", `/accounts/${id}/legal-entities`);

/** A Worker's page in the Worker App, as a Tool's link. */
export const workerLink = (id: string) => linkTo("worker", `/workers/${id}`);
