import { fireEvent, render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { expect, it } from "vitest";

import type { MistakeAnswer } from "../lib/mistakes";
import { DeleteCopies } from "./mistakes";

it("says why Files refused to note that copies were deleted", async () => {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <DeleteCopies id="1" side="counterparty" answer={null} erased={false} />
      ),
    },
    {
      path: "/transfers/1/mistake",
      action: (): MistakeAnswer => ({ failure: "finished" }),
    },
  ]);
  render(<Stub />);
  fireEvent.click(
    screen.getByRole("button", { name: /^I’ve deleted my copies/ }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Not confirmedThis Transfer has already ended.",
  );
});
