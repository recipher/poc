import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { createContext, type RouterContextProvider } from "react-router";

import { dashboardDataContext } from "../data/dashboard.server.ts";
import { askHats, type Hats, type Sections } from "../data/sections.server.ts";

/** Whose Home the request's is, and so what's on it. */
export type HomeOf =
  /** FGA didn't say. */
  | { view: "unavailable" }
  | { view: "administrator" }
  | { view: "sections"; sections: Sections; usesFiles: boolean };

const asked = createContext<Promise<HomeOf> | null>(null);

/**
 * Whose Home the request's is, narrowed to the Account `account` if it's one
 * of theirs. Found out once a request, whichever of its loaders asks first.
 */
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

/** The Account the address asks for, whether or not it's one of theirs. */
export const accountAskedFor = ({ url }: Request) =>
  new URL(url).searchParams.get("account");
