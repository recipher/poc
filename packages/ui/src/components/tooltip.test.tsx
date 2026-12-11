import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  type TooltipColour,
} from "./tooltip";

/** The open tooltip's body and its arrow, drawn in `colour`. */
function open(colour?: TooltipColour) {
  render(
    <TooltipProvider>
      <Tooltip open>
        <TooltipTrigger>Mar 2027</TooltipTrigger>
        <TooltipContent colour={colour}>Live v2</TooltipContent>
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
    expect(arrow).toHaveClass("bg-foreground", "fill-foreground");
  });

  it.each([
    ["green", "bg-emerald-50", "fill-emerald-50"],
    ["amber", "bg-amber-50", "fill-amber-50"],
    ["red", "bg-red-50", "fill-red-50"],
    ["plain", "bg-background", "fill-background"],
  ] as const)(
    "colours its body and arrow together in %s",
    (colour, background, fill) => {
      const { body, arrow } = open(colour);

      expect(body).toHaveAttribute("data-colour", colour);
      expect(body).toHaveClass(background);
      expect(body).not.toHaveClass("bg-foreground");
      expect(arrow).toHaveClass(background, fill);
      expect(arrow).not.toHaveClass("bg-foreground");
    },
  );
});
