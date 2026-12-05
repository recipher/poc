import { describe, expect, it, vi } from "vitest";

import UsersRedirect from "./page";

const { redirect } = vi.hoisted(() => ({
  redirect: vi.fn((url: string): never => {
    throw new Error(`Redirected to ${url}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect }));

function visit(searchParams: Record<string, string | string[] | undefined>) {
  return UsersRedirect({
    params: Promise.resolve({}),
    searchParams: Promise.resolve(searchParams),
  } as Parameters<typeof UsersRedirect>[0]);
}

describe("/users", () => {
  it("redirects to the list", async () => {
    await expect(visit({})).rejects.toThrow("Redirected to /");
  });

  it("keeps the search and page, repeated values too", async () => {
    await expect(visit({ q: "al", page: "2", x: ["a", "b"] })).rejects.toThrow(
      "Redirected to /?q=al&page=2&x=a&x=b",
    );
  });
});
