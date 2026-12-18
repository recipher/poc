import type { Asker } from "@poc/fga";
import type { RouterContextProvider } from "react-router";

import {
  type EntitiesData,
  entitiesDataContext,
} from "../data/legal-entities.server.ts";
import { fgaContext } from "../lib/fga.server.ts";

/**
 * What Entities hands its Tools: its data, read as the request's User, and
 * their asker, the same two a loader takes from the request's context.
 */
export interface EntitiesToolContext {
  entities: EntitiesData;
  asker: Asker;
}

/** A request's {@link EntitiesToolContext}, as the root's middleware left it. */
export function entitiesToolContext(
  context: Readonly<RouterContextProvider>,
): EntitiesToolContext {
  return {
    entities: context.get(entitiesDataContext),
    asker: context.get(fgaContext),
  };
}
