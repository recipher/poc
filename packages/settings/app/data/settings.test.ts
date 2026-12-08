import { describe, expect, it } from "vitest";

import { createSettingsData } from "./settings.server";

const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: ["administrator"],
};

describe("me", () => {
  it("gives the User's name and email", async () => {
    const settings = createSettingsData({ user: ada });

    expect(await settings.me()).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
  });
});
