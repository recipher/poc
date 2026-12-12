import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RecordHeader } from "./record-header";

describe("RecordHeader", () => {
  it("shows the record's name, badges, actions, summary and details", () => {
    render(
      <RecordHeader
        title="Ada Lovelace"
        badges={<span>Archived</span>}
        actions={<button type="button">Edit</button>}
        summary={
          <>
            <span>Engineer</span>
            <span>Active</span>
          </>
        }
        details={[
          { label: "Location", value: "London" },
          { label: "Started", value: "10 Dec 2015" },
        ]}
      />,
    );

    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("heading", { level: 2, name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(within(header).getByText("Archived")).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(within(header).getByText("Engineer")).toBeInTheDocument();
    expect(within(header).getByText("Active")).toBeInTheDocument();
    expect(
      within(header)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Location", "Started"]);
    expect(
      within(header)
        .getAllByRole("definition")
        .map((definition) => definition.textContent),
    ).toEqual(["London", "10 Dec 2015"]);
  });

  it("pairs each label with its value", () => {
    render(
      <RecordHeader
        title="Acme"
        details={[{ label: "Seats", value: <strong>12</strong> }]}
      />,
    );

    expect(screen.getByText("Seats").nextElementSibling).toHaveTextContent(
      "12",
    );
  });

  it("leaves the details panel out when there are none", () => {
    render(<RecordHeader title="Recipher Ltd" details={[]} />);

    expect(screen.getByRole("banner").querySelector("dl")).toBeNull();
  });

  it("shows its back link on the title's left", () => {
    render(
      <RecordHeader
        title="Acme"
        back={<a href="/">All accounts</a>}
        details={[]}
      />,
    );

    const back = screen.getByRole("link", { name: "All accounts" });
    expect(back.nextElementSibling).toContainElement(
      screen.getByRole("heading", { level: 2, name: "Acme" }),
    );
  });
});
