import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";

/**
 * What Service's loaders read, for one request. Nothing yet: the Trail's
 * reads come with the Page view table (ADR 0037).
 */
export type ServiceData = Record<never, never>;

/** Service's data, read from its own database as `service_app`. */
export function createServiceData(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- no reads yet
  db: Kysely<DB>,
): ServiceData {
  return {};
}

/**
 * The request's `ServiceData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const serviceDataContext = createContext<ServiceData>();
