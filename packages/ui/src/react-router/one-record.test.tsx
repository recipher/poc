import { render, screen } from "@testing-library/react";
import { createRoutesStub, Outlet } from "react-router";
import { expect, it } from "vitest";

import { oneRecordOutlet, useOneRecord } from ".";

function Page() {
  return <p>{useOneRecord() ? "In the profile split" : "Beside the list"}</p>;
}

function renderPageIn(Layout: () => React.ReactNode) {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: Layout,
      children: [{ index: true, Component: Page }],
    },
  ]);
  render(<Stub />);
}

it("tells a page its list layout shows one record", async () => {
  renderPageIn(() => <Outlet context={oneRecordOutlet} />);
  expect(await screen.findByText("In the profile split")).toBeInTheDocument();
});

it("tells a page there's a list when its layout says nothing", async () => {
  renderPageIn(() => <Outlet />);
  expect(await screen.findByText("Beside the list")).toBeInTheDocument();
});
