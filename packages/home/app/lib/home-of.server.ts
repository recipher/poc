import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { createContext, type RouterContextProvider } from "react-router";

import { dashboardDataContext } from "../data/dashboard.server.ts";
import { askHats, type Hats, type Sections } from "../data/sections.server.ts";

export type HomeOf =
  | { view: "unavailable" }
  | { view: "administrator" }
  | { view: "sections"; sections: Sections; usesFiles: boolean };

const asked = createContext<Promise<HomeOf> | null>(null);

/** Memoized per request so multiple loaders share one resolution. */
export function homeOf(
  context: Readonly<RouterContextProvider>,
  account: string | null,
): Promise<HomeOf> {
  const already = context.get(asked);
  if (already) return already;
  const home = findOut(context, account);
  context.set(asked, home);
  return home;
}

async function findOut(
  context: Readonly<RouterContextProvider>,
  account: string | null,
): Promise<HomeOf> {
  const asker = context.get(fgaContext);
  let hats: Hats;
  try {
    hats = await askHats(asker);
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    return { view: "unavailable" };
  }
  if (hats.administrator) return { view: "administrator" };
  const sections = await context
    .get(dashboardDataContext)
    .getSections(asker, hats, account);
  return { view: "sections", sections, usesFiles: hats.filesUser };
}

export const accountAskedFor = ({ url }: Request) =>
  new URL(url).searchParams.get("account");
