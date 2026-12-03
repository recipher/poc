import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SearchInput } from "./search-input";

describe("SearchInput", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(value = "") {
    const onSearch = vi.fn();
    const view = render(
      <SearchInput label="Search" value={value} onSearch={onSearch} />,
    );
    return { onSearch, view, box: screen.getByRole("searchbox") };
  }

  it("is a GET form submitting q", () => {
    const { box } = setup("ali");

    expect(screen.getByRole("search", { name: "Search" })).toHaveAttribute(
      "method",
      "get",
    );
    expect(box).toHaveAttribute("name", "q");
    expect(box).toHaveValue("ali");
  });

  it("searches once typing pauses", () => {
    const { onSearch, box } = setup();

    for (const query of ["a", "al", "ali"]) {
      fireEvent.change(box, { target: { value: query } });
      act(() => vi.advanceTimersByTime(50));
    }
    expect(onSearch).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(200));
    expect(onSearch).toHaveBeenCalledOnce();
    expect(onSearch).toHaveBeenCalledWith("ali");
  });

  it("searches straight away on Enter", () => {
    const { onSearch, box } = setup();

    fireEvent.change(box, { target: { value: "ali" } });
    fireEvent.submit(screen.getByRole("search"));

    expect(onSearch).toHaveBeenCalledOnce();
    expect(onSearch).toHaveBeenCalledWith("ali");
    act(() => vi.advanceTimersByTime(200));
    expect(onSearch).toHaveBeenCalledOnce();
  });

  it("shows a new value unless it's being typed in", () => {
    const { view, box, onSearch } = setup("ali");

    view.rerender(<SearchInput label="Search" value="" onSearch={onSearch} />);
    expect(box).toHaveValue("");

    box.focus();
    view.rerender(
      <SearchInput label="Search" value="bob" onSearch={onSearch} />,
    );
    expect(box).toHaveValue("");
  });
});
