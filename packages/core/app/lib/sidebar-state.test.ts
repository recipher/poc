import { describe, expect, it } from "vitest";

import { readSidebarOpen } from "./sidebar-state";

describe("readSidebarOpen", () => {
  it("defaults to minimal when there is no cookie", () => {
    expect(readSidebarOpen(null)).toBe(false);
    expect(readSidebarOpen("theme=dark")).toBe(false);
  });

  it("reads the saved mode", () => {
    expect(readSidebarOpen("sidebar_state=true")).toBe(true);
    expect(readSidebarOpen("theme=dark; sidebar_state=true")).toBe(true);
    expect(readSidebarOpen("theme=dark; sidebar_state=false")).toBe(false);
  });
});
