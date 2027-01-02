import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Toaster, toastError, toastSuccess } from "./components/sonner";
import { expectNoToast, findToast, queryToast } from "./testing";

/** A page with a live region of its own, as a pager or a list has. */
const page = (
  <>
    <p role="status">3 Workers</p>
    <Toaster theme="light" />
  </>
);

describe("the toast helpers", () => {
  it("find a success and an error by role, not the page's own status", async () => {
    render(page);
    expect(queryToast("status")).toBeNull();

    act(() => void toastSuccess("Ana added"));
    expect(await findToast("status")).toHaveTextContent("Ana added");
    expect(queryToast("alert")).toBeNull();

    act(() => void toastError("Ana wasn't added"));
    expect(await findToast("alert")).toHaveTextContent("Ana wasn't added");
  });

  it("find none on a page with no Toaster", async () => {
    render(<p role="status">3 Workers</p>);
    expect(queryToast("status")).toBeNull();
    await expectNoToast();
  });

  it("refuse a toast that shows late, by what it says", async () => {
    render(page);
    act(() => void toastSuccess("Ana added"));
    await expect(expectNoToast()).rejects.toThrow("Ana added");
  });
});
