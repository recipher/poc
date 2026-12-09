import { describe, expect, it } from "vitest";

import { authorOf } from "./author.ts";

describe("authorOf", () => {
  it("keeps only the id, name and email of a User carrying more", () => {
    const user = {
      id: "auth0|alice",
      name: "Alice",
      email: "alice@example.com",
      blocked: false,
      roles: ["Administrator"],
    };

    expect(authorOf(user)).toStrictEqual({
      id: "auth0|alice",
      name: "Alice",
      email: "alice@example.com",
    });
  });
});
