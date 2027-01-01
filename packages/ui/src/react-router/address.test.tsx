import { render, screen } from "@testing-library/react";
import { createRoutesStub, Form, Link } from "react-router";
import { expect, it } from "vitest";

import { useAddressSearch, useOwnFormAction } from ".";

function Page() {
  return (
    <>
      <Link to={{ pathname: "/new", search: useAddressSearch() }}>Add</Link>
      <Form method="post" action={useOwnFormAction()} aria-label="Archive" />
    </>
  );
}

// React Router gives a page the first in the browser and the second on the server.
it.each(["?archived&q=a%26b", "?archived=&q=a%26b"])(
  "writes the address %s the same on the server and in the browser",
  async (search) => {
    const Stub = createRoutesStub([
      { path: "/list", children: [{ index: true, Component: Page }] },
    ]);
    render(<Stub initialEntries={[`/list${search}`]} />);

    expect(await screen.findByRole("link", { name: "Add" })).toHaveAttribute(
      "href",
      "/new?archived&q=a%26b",
    );
    expect(screen.getByRole("form", { name: "Archive" })).toHaveAttribute(
      "action",
      "/list?index&archived&q=a%26b",
    );
  },
);
