import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LoadingPage } from "./loading-page";
import { StatusPage } from "./status-page";

describe("LoadingPage", () => {
  it("shows the App's name with a Loading pill", () => {
    render(<LoadingPage app="Worker" />);

    const heading = screen.getByRole("heading", { level: 1, hidden: true });
    expect(heading).toHaveTextContent("Worker Loading");
  });

  it("announces only that the App is loading", () => {
    render(<LoadingPage app="Worker" />);

    const [announced, shown] = screen.getByRole("status").children;
    expect(announced).toHaveTextContent(/^Loading Worker…$/);
    expect(shown).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("puts its heading where the App's error page puts its own", () => {
    const { container: loading } = render(<LoadingPage app="Worker" />);
    const { container: error } = render(
      <StatusPage error={{ status: 404 }} app="Worker" />,
    );

    const column = ".status-page.framed > .column > h1:first-child > .pill";
    expect(loading.querySelector(column)).toHaveTextContent("Loading");
    expect(error.querySelector(column)).toHaveTextContent("Not found");
  });

  it("shows the App's name as text, never as markup", () => {
    render(<LoadingPage app="<b>Worker</b>" />);

    expect(
      screen.getByRole("heading", { level: 1, hidden: true }),
    ).toHaveTextContent("<b>Worker</b>");
  });
});
