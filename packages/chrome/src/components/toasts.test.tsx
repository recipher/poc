import { toastSuccess } from "@poc/ui/components/sonner";
import { findToast } from "@poc/ui/testing";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Toasts } from "./toasts";

afterEach(() => document.documentElement.classList.remove("dark"));

describe("Toasts", () => {
  it("shows a toast in the theme the page is drawn in, as it changes", async () => {
    render(<Toasts />);
    act(() => void toastSuccess("Ana added"));
    const toaster = (await findToast("status")).closest(
      "[data-sonner-toaster]",
    );
    expect(toaster).toHaveAttribute("data-sonner-theme", "light");

    act(() => document.documentElement.classList.add("dark"));
    await waitFor(() =>
      expect(toaster).toHaveAttribute("data-sonner-theme", "dark"),
    );
  });
});
