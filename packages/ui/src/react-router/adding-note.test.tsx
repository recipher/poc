import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRoutesStub, Form, redirect } from "react-router";
import { expect, it } from "vitest";

import { useAddingNote } from ".";

function Page() {
  const { adding, added } = useAddingNote();
  return (
    <>
      <p>{`${adding ? "Adding" : "Idle"}, ${added} added`}</p>
      <Form method="post">
        <button name="text" value="Rang them.">
          Add Note
        </button>
        <button name="intent" value="archive">
          Archive
        </button>
      </Form>
    </>
  );
}

/** Draws the page with an action that waits for `answer`, and presses `button`. */
async function press(button: string) {
  let answer!: (value: unknown) => void;
  const answered = new Promise((resolve) => (answer = resolve));
  const Stub = createRoutesStub([
    { path: "/", Component: Page, action: () => answered },
  ]);
  render(<Stub />);
  fireEvent.click(await screen.findByRole("button", { name: button }));
  return (value: unknown) =>
    act(async () => {
      answer(value);
      await answered;
    });
}

it("counts a Note once the page has loaded with it", async () => {
  const answer = await press("Add Note");
  expect(await screen.findByText("Adding, 0 added")).toBeInTheDocument();

  await answer(redirect("/"));

  expect(await screen.findByText("Idle, 1 added")).toBeInTheDocument();
});

it("doesn't count one that was refused", async () => {
  const answer = await press("Add Note");

  await answer({ errors: { text: "Enter a Note" }, values: { text: "" } });

  expect(await screen.findByText("Idle, 0 added")).toBeInTheDocument();
});

it("leaves the page's other forms alone", async () => {
  const answer = await press("Archive");
  expect(screen.getByText("Idle, 0 added")).toBeInTheDocument();

  await answer(redirect("/"));

  expect(await screen.findByText("Idle, 0 added")).toBeInTheDocument();
});
