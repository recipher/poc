import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { DetailList } from "./detail-list";

it("names each value by its label", () => {
  render(
    <DetailList
      details={[
        { label: "Location", value: "London" },
        { label: "Seats", value: <strong>12</strong> },
      ]}
    />,
  );

  expect(
    screen
      .getAllByRole("term")
      .map((term) => [
        term.textContent,
        term.nextElementSibling?.textContent,
        term.nextElementSibling?.tagName,
      ]),
  ).toEqual([
    ["Location", "London", "DD"],
    ["Seats", "12", "DD"],
  ]);
});
