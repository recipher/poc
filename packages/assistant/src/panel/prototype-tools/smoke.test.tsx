/** PROTOTYPE, throwaway: every variant plays every scene without throwing. */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { scenes } from "./scenes.ts";
import { variants } from "./variants.tsx";

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.setItem("poc:assistant-prototype", "{}");
});
afterEach(() => {
  vi.useRealTimers();
});

it("plays every scene in every variant, and confirms an action", async () => {
  const { useToolsPrototype } = await import("./prototype.tsx");
  function Harness() {
    const prototype = useToolsPrototype();
    return (
      <MemoryRouter>
        {prototype?.bar}
        {prototype?.transcript}
        {prototype?.dock}
      </MemoryRouter>
    );
  }
  render(<Harness />);
  const play = () => act(() => vi.advanceTimersByTimeAsync(6000));
  for (const variant of variants) {
    expect(screen.getByText(`${variant.key} (${variant.name})`)).toBeVisible();
    for (const scene of scenes) {
      expect(screen.getByText(scene.note)).toBeVisible();
      await play();
      expect(screen.getByText(/reply: ended/)).toBeVisible();
      if (scene.key === "action") {
        expect(screen.getByText(/action: proposed/)).toBeVisible();
        fireEvent.click(
          screen.getByRole("button", { name: /^(Confirm|Request 2 days)$/ }),
        );
        await play();
        expect(screen.getByText(/action: done/)).toBeVisible();
      }
      if (scene.key === "action-stale") {
        fireEvent.click(
          screen.getByRole("button", { name: /^(Confirm|Request 2 days)$/ }),
        );
        await play();
        expect(screen.getByText(/action: out of date/)).toBeVisible();
        expect(
          screen.getAllByText(/You now have Leave on Tue 22 Dec already/)[0],
        ).toBeVisible();
      }
      fireEvent.keyDown(document.body, { key: "]" });
    }
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
  }
});
