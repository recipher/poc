import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderAt } from "../test/render";

const sst = vi.hoisted(() => ({ Resource: {} as Record<string, unknown> }));
vi.mock("sst", () => sst);

beforeEach(() => {
  sst.Resource = {};
});

describe("Payroll's page", () => {
  it("heads it with Payroll, with no Sections", async () => {
    renderAt("/");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Payroll" }),
    ).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull();
  });

  it("leads out of the Shell to the application it replaces", async () => {
    sst.Resource = { OldPayroll: { url: "https://payroll.example" } };
    renderAt("/");

    const link = await screen.findByRole("link", {
      name: "the current Payroll",
    });
    expect(link).toHaveAttribute("href", "https://payroll.example");
    expect(link).toHaveAttribute("target", "_top");
  });

  it.each([{}, { OldPayroll: {} }, { OldPayroll: { url: "" } }])(
    "has no such link on a stage without its address (%j)",
    async (resource) => {
      sst.Resource = resource;
      renderAt("/");

      expect(
        await screen.findByText("Payroll is still being built here."),
      ).toBeVisible();
      expect(screen.queryByRole("link")).toBeNull();
    },
  );
});
