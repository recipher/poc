import type { UnmigratedSlug } from "@poc/chrome/apps";
import { describe, expect, it, vi } from "vitest";

import { unmigratedHrefs } from "./apps.server";

// A stand-in Unmigrated Application, as none is listed.
vi.mock("@poc/chrome/apps", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@poc/chrome/apps")>()),
  unmigratedApplications: [
    {
      slug: "pensions",
      label: "Pensions",
      icon: () => null,
      after: "account",
    },
  ],
}));

/** The stand-in's link, whose slug `UnmigratedSlug` doesn't know. */
const pensions = (link: { url?: string }) =>
  ({ pensions: () => link }) as Record<UnmigratedSlug, () => typeof link>;

describe("unmigratedHrefs", () => {
  it("resolves an Unmigrated Application's address from its link's url", () => {
    expect(
      unmigratedHrefs(pensions({ url: "https://pensions.example/home" })),
    ).toEqual({ pensions: "https://pensions.example/home" });
  });

  it.each([{ url: undefined }, { url: "" }, {}])(
    "resolves none for one whose link has no url on this stage (%j)",
    (link) => {
      expect(unmigratedHrefs(pensions(link))).toEqual({});
    },
  );
});
