import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { dashboard } from "../data/dashboard";
import Home, { loader } from "./home";

async function renderHome() {
  const Stub = createRoutesStub([
    { path: "/", Component: Home, loader },
  ] as Parameters<typeof createRoutesStub>[0]);
  render(<Stub />);
  await screen.findByRole("heading", { name: "Home" });
}

describe("Home", () => {
  it("shows the key figures", async () => {
    await renderHome();

    const figures = screen.getByRole("region", { name: "Key figures" });
    for (const stat of dashboard.stats) {
      expect(within(figures).getByText(stat.label)).toBeInTheDocument();
      expect(within(figures).getByText(stat.value)).toBeInTheDocument();
    }
  });

  it("shows recent activity with fixed times", async () => {
    await renderHome();

    expect(
      screen.getByRole("heading", { name: "Recent activity" }),
    ).toBeInTheDocument();
    const first = screen.getByText(dashboard.activity[0].text).closest("li")!;
    expect(within(first).getByText("Thu 09:42")).toHaveAttribute(
      "datetime",
      "2026-12-03T09:42:00Z",
    );
  });

  it("charts the week, the busiest day full height", async () => {
    await renderHome();

    expect(
      screen.getByRole("heading", { name: "This week" }),
    ).toBeInTheDocument();
    const wednesday = screen.getByText("Wed").closest("li")!;
    expect(
      wednesday.querySelector<HTMLElement>("[aria-hidden]")!.style.height,
    ).toBe("100%");
  });
});
