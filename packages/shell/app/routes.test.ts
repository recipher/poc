import { apps } from "@poc/chrome/apps";
import { expect, it } from "vitest";

import { reservedSlugs } from "./routes";

it("gives no App a slug the Shell's own static paths take", () => {
  const slugs: readonly string[] = apps.map(({ slug }) => slug);
  for (const reserved of reservedSlugs) expect(slugs).not.toContain(reserved);
});
