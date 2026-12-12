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
    expect(arrow).toHaveClass(
      "bg-foreground",
      "fill-foreground",
      "translate-y-[calc(-50%_-_2px)]",
    );
  });

  it.each([
    ["green", "bg-emerald-50", "fill-emerald-50", "border-emerald-400"],
    ["amber", "bg-amber-50", "fill-amber-50", "border-amber-400"],
    ["red", "bg-red-50", "fill-red-50", "border-red-300"],
    ["plain", "bg-background", "fill-background", "border-border"],
  ] as const)(
    "colours its body and arrow together in %s, the arrow's outer sides bordered as the body is",
    (colour, background, fill, border) => {
      const { body, arrow } = open(colour);

      expect(body).toHaveAttribute("data-colour", colour);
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
