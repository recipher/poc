import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { BackLink } from "./back-link";

it("names where it goes, in the App's own link", () => {
  render(
    <BackLink
      place="Workers"
      renderLink={(props) => <a href="/?q=ana" {...props} />}
    />,
  );

  expect(screen.getByRole("link", { name: "Back to Workers" })).toHaveAttribute(
    "href",
    "/?q=ana",
  );
});
