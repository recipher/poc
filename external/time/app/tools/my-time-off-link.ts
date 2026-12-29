import { shellPath } from "@poc/frame/shell";

import { sectionPaths } from "../lib/sections.ts";
import { slug } from "../lib/slug.ts";

export const myTimeOffLink = (year: number, timeOffId?: string) =>
  shellPath(slug, {
    path: `${sectionPaths.myTime}/${year}`,
    search: timeOffId === undefined ? "" : `?timeoff=${timeOffId}`,
    hash: "",
  });
