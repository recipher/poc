import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createRoutesStub, Form, redirect } from "react-router";
import { describe, expect, it } from "vitest";

import { useAdding, useAddingNote, useEditingDays } from ".";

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
async function press(button: string, Component = Page) {
  let answer!: (value: unknown) => void;
  const answered = new Promise((resolve) => (answer = resolve));
  const Stub = createRoutesStub([
    { path: "/", Component, action: () => answered },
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

describe("useEditingDays", () => {
  function Days() {
    const { saving, added } = useEditingDays();
    return (
      <>
        <p>{`${saving ? "Saving" : "Idle"}, ${added} added`}</p>
        {["closure add", "closure remove", "holiday remove"].map((what) => {
          const [day, intent] = what.split(" ");
          return (
            <Form key={what} method="post">
              <input type="hidden" name="day" value={day} />
              <button name="intent" value={intent}>
                {what}
              </button>
            </Form>
          );
        })}
      </>
    );
  }

  it("is saving for any day sent, and counts only the Closures added", async () => {
    for (const [what, added] of [
      ["closure add", 1],
      ["closure remove", 0],
      ["holiday remove", 0],
    ] as const) {
      const answer = await press(what, Days);
      expect(await screen.findByText("Saving, 0 added")).toBeInTheDocument();

      await answer(redirect("/"));

      expect(
        await screen.findByText(`Idle, ${added} added`),
      ).toBeInTheDocument();
      cleanup();
    }
  });
});

it("counts the form with the fields given, and no other", async () => {
  function Members() {
    const { adding, added } = useAdding({ intent: "add" });
    return (
      <Form method="post">
        <p>{`${adding ? "Adding" : "Idle"}, ${added} added`}</p>
        <button name="intent" value="add">
          Add
        </button>
        <button name="intent" value="remove">
          Remove
        </button>
      </Form>
    );
  }
  for (const [button, added] of [
    ["Add", 1],
    ["Remove", 0],
  ] as const) {
    const answer = await press(button, Members);
    await answer(redirect("/"));
    expect(await screen.findByText(`Idle, ${added} added`)).toBeInTheDocument();
    cleanup();
  }
});
