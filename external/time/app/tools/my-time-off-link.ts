import { shellPath } from "@poc/frame/shell";

import { sectionPaths } from "../lib/sections.ts";
import { slug } from "../lib/slug.ts";

/**
 * The Shell path of My time off in the Leave year starting in `year`, with
 * the Time off `timeOffId` opened, if given: a Tool's link to either.
 */
export const myTimeOffLink = (year: number, timeOffId?: string) =>
  shellPath(slug, {
    path: `${sectionPaths.myTime}/${year}`,
    search: timeOffId === undefined ? "" : `?timeoff=${timeOffId}`,
    hash: "",
  });
