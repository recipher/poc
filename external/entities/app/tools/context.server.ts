import type { Asker } from "@poc/fga";
import type { RouterContextProvider } from "react-router";

import {
  type EntitiesData,
  entitiesDataContext,
} from "../data/legal-entities.server.ts";
import { fgaContext } from "../lib/fga.server.ts";

export interface EntitiesToolContext {
  entities: EntitiesData;
  asker: Asker;
}

export function entitiesToolContext(
  context: Readonly<RouterContextProvider>,
): EntitiesToolContext {
  return {
    entities: context.get(entitiesDataContext),
    asker: context.get(fgaContext),
  };
}
