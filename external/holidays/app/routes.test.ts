import { matchRoutes, type RouteObject } from "react-router";
import { describe, expect, it } from "vitest";

import routes from "./routes";

/** The route modules `routes.ts` matches `path` to, outermost first. */
const modulesAt = (path: string) =>
  matchRoutes(routes as RouteObject[], path)?.map(
    ({ route }) => (route as unknown as { file: string }).file,
  );

const countries = ["routes/sections.tsx", "routes/countries.tsx"];

describe("Holidays' routes", () => {
  it.each([
    ["/", [...countries, "routes/countries-index.tsx"]],
    ["/countries/gb", [...countries, "routes/country.tsx"]],
    ["/countries/gb/2026", [...countries, "routes/country-year.tsx"]],
    [
      "/countries/gb/2026/holidays/new",
      [...countries, "routes/country-year.tsx", "routes/holiday-new.tsx"],
    ],
    ["/sync", [...countries, "routes/sync.tsx"]],
    [
      "/working-weeks",
      [
        "routes/sections.tsx",
        "routes/working-weeks.tsx",
        "routes/working-weeks-grid.tsx",
      ],
    ],
    [
      "/working-weeks/changes",
      [
        "routes/sections.tsx",
        "routes/working-weeks.tsx",
        "routes/working-weeks-changes.tsx",
      ],
    ],
    ["/working-weeks/gb", ["routes/not-found.tsx"]],
    ["/tools", ["routes/tools.ts"]],
  ])("serves %s", (path, modules) => {
    expect(modulesAt(path)).toEqual(modules);
  });
});
