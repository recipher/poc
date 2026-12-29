import type { Location } from "react-router";

import { templatesPath } from "./template-table";

/**
 * What the page's scroll position is kept under: its own visit, but for the
 * table of templates, which is long and found where it was left by whichever
 * way back, its own link included.
 */
export const scrollKey = ({
  pathname,
  key,
}: Pick<Location, "pathname" | "key">) =>
  pathname === templatesPath ? pathname : key;
