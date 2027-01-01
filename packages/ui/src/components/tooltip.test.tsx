import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Tone } from "../lib/tone";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";

function open(tone?: Tone) {
  render(
    <TooltipProvider>
      <Tooltip open>
        <TooltipTrigger>Mar 2027</TooltipTrigger>
        <TooltipContent tone={tone}>Live v2</TooltipContent>
      </Tooltip>
    </TooltipProvider>,
  );
  const body = document.querySelector<HTMLElement>(
    "[data-slot=tooltip-content]",
  )!;
  const arrow = body.querySelector("svg")!;
  return { body, arrow };
}

describe("TooltipContent", () => {
  it("says what it says", async () => {
    open();

    expect(await screen.findByRole("tooltip")).toHaveTextContent("Live v2");
  });

  it("is drawn in the foreground colour by default, its arrow too", () => {
    const { body, arrow } = open();

    expect(body).toHaveClass("bg-foreground", "text-background");
    expect(arrow).toHaveClass(
      "bg-foreground",
      "fill-foreground",
      "translate-y-[calc(-50%_-_2px)]",
    );
  });

  it.each([
    ["neutral", "bg-neutral-fill", "fill-neutral-fill", "border-neutral-edge"],
    [
      "progress",
      "bg-progress-fill",
      "fill-progress-fill",
      "border-progress-edge",
    ],
    ["success", "bg-success-fill", "fill-success-fill", "border-success-edge"],
    ["warning", "bg-warning-fill", "fill-warning-fill", "border-warning-edge"],
    [
      "critical",
      "bg-critical-fill",
      "fill-critical-fill",
      "border-critical-edge",
    ],
  ] as const)(
    "colours its body and arrow together in %s, the arrow's outer sides bordered as the body is",
    (tone, background, fill, border) => {
      const { body, arrow } = open(tone);

      expect(body).toHaveAttribute("data-tone", tone);
      expect(body).toHaveClass(background, border);
      expect(body).not.toHaveClass("bg-foreground");
      expect(arrow).toHaveClass(
        background,
        fill,
        border,
        "border-r",
        "border-b",
      );
      expect(arrow).not.toHaveClass("bg-foreground");
      // A pixel further out than the default's, so its border meets the
      // body's edge rather than sitting a pixel inside it.
      expect(arrow).toHaveClass("translate-y-[calc(-50%_-_1px)]");
    },
  );
});
