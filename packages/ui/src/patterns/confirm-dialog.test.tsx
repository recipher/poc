import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";

import { Button } from "../components/button";
import type { Noun } from "../lib/noun";
import { ArchiveDialog, ConfirmDialog } from "./confirm-dialog";

const worker: Noun = { one: "Worker", many: "Workers", a: "a", it: "they" };
const account: Noun = { one: "Account", many: "Accounts", a: "an", it: "it" };

// jsdom says the page has no focus while its body does, and a browser says it has.
beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

/** A dialog whose action runs until the test says how it went. */
function Removal({
  irreversible,
  children,
  onSent = () => {},
}: {
  irreversible?: boolean;
  children?: React.ReactNode;
  onSent?: (sent: Record<string, FormDataEntryValue>) => void;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const [removed, setRemoved] = useState(false);
  return (
    <section tabIndex={-1} aria-label="Members">
      {!removed && (
        <ConfirmDialog
          trigger={<Button>Remove</Button>}
          verb="Remove"
          record="ana@example.com"
          text="They lose their roles. You can add them again."
          irreversible={irreversible}
          running={running}
          error={error}
          renderForm={(props) => (
            <form
              {...props}
              onSubmit={(event) => {
                event.preventDefault();
                onSent(Object.fromEntries(new FormData(event.currentTarget)));
                setRunning(true);
              }}
            />
          )}
        >
          {children}
        </ConfirmDialog>
      )}
      <div data-testid="answers">
        <button
          onClick={() => {
            setRunning(false);
            setError(undefined);
          }}
        >
          Works
        </button>
        <button
          onClick={() => {
            setRunning(false);
            setRemoved(true);
          }}
        >
          Works and goes
        </button>
        <button
          onClick={() => {
            setRunning(false);
            setError("Couldn’t remove them.");
          }}
        >
          Fails
        </button>
      </div>
    </section>
  );
}

const dialog = () =>
  screen.queryByRole("dialog", { name: "Remove ana@example.com?" });
const inside = (name: string) =>
  Array.from(dialog()!.querySelectorAll("button")).find(
    (button) => button.textContent === name,
  )!;
const answer = (name: string) =>
  fireEvent.click(
    Array.from(screen.getByTestId("answers").querySelectorAll("button")).find(
      (button) => button.textContent === name,
    )!,
  );

function open(props: React.ComponentProps<typeof Removal> = {}) {
  render(<Removal {...props} />);
  const trigger = screen.getByRole("button", { name: "Remove" });
  fireEvent.click(trigger);
  return trigger;
}

it("asks about the action and the record, and closes again on Cancel", async () => {
  const onSent = vi.fn();
  const trigger = open({ onSent });
  expect(dialog()).toHaveAccessibleDescription(
    "They lose their roles. You can add them again.",
  );

  fireEvent.click(inside("Cancel"));

  expect(dialog()).not.toBeInTheDocument();
  expect(onSent).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(trigger).toHaveFocus());
});

it("stays open until the action finishes, with its buttons disabled and focus inside", async () => {
  const trigger = open();
  inside("Remove").focus();
  fireEvent.click(inside("Remove"));

  expect(inside("Remove")).toBeDisabled();
  expect(inside("Cancel")).toBeDisabled();
  expect(dialog()).toHaveFocus();
  fireEvent.keyDown(dialog()!, { key: "Escape" });
  expect(dialog()).toBeInTheDocument();

  answer("Works");

  expect(dialog()).not.toBeInTheDocument();
  await vi.waitFor(() => expect(trigger).toHaveFocus());
});

it("shows an error inside, ready to try again", () => {
  open();
  inside("Remove").focus();
  fireEvent.click(inside("Remove"));
  answer("Fails");

  expect(dialog()).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t remove them.");
  expect(inside("Remove")).toBeEnabled();
  expect(inside("Remove")).toHaveFocus();

  fireEvent.click(inside("Remove"));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  answer("Works");
  expect(dialog()).not.toBeInTheDocument();
});

it("forgets an error once it's closed", () => {
  const trigger = open();
  fireEvent.click(inside("Remove"));
  answer("Fails");
  fireEvent.click(inside("Cancel"));

  fireEvent.click(trigger);

  expect(dialog()).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("moves focus to what was around its button, where the action takes that away", async () => {
  open();
  fireEvent.click(inside("Remove"));
  answer("Works and goes");

  expect(dialog()).not.toBeInTheDocument();
  await vi.waitFor(() =>
    expect(screen.getByRole("region", { name: "Members" })).toHaveFocus(),
  );
});

it("leaves focus in the Shell, around the App", async () => {
  vi.mocked(document.hasFocus).mockReturnValue(false);
  const trigger = open();
  fireEvent.click(inside("Remove"));
  answer("Works");

  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(trigger).not.toHaveFocus();
});

it("sends what its extra content holds", () => {
  const onSent = vi.fn();
  open({
    onSent,
    children: <input name="reason" aria-label="Reason" defaultValue="Left" />,
  });

  fireEvent.click(inside("Remove"));

  expect(onSent).toHaveBeenCalledWith({ reason: "Left" });
});

it("is red only when the action can't be undone", () => {
  const { unmount } = render(<Removal />);
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  expect(inside("Remove")).not.toHaveAttribute("data-variant", "destructive");
  unmount();

  open({ irreversible: true });
  expect(inside("Remove")).toHaveAttribute("data-variant", "destructive");
});

const archiving = { running: false, renderForm: () => <form /> };

it.each([
  [
    worker,
    "They leave the list of Workers, but their link still works. To restore them, turn on Show Archived under Filter.",
  ],
  [
    account,
    "It leaves the list of Accounts, but its link still works. To restore it, turn on Show Archived under Filter.",
  ],
])("says what archiving does to $one", (noun, text) => {
  render(<ArchiveDialog noun={noun} name="Ana Silva" {...archiving} />);
  fireEvent.click(screen.getByRole("button", { name: "Archive" }));

  expect(
    screen.getByRole("dialog", { name: "Archive Ana Silva?" }),
  ).toHaveAccessibleDescription(text);
});

it("leaves out Filter where Show Archived is on the page itself", () => {
  render(
    <ArchiveDialog
      noun={{ one: "Pay group", many: "Pay groups", a: "a", it: "it" }}
      name="Monthly"
      leaves="It leaves the Pay groups tab."
      switchOnPage
      running={false}
      renderForm={(props) => <form {...props} />}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Archive" }));
  expect(
    screen.getByRole("dialog", { name: "Archive Monthly?" }),
  ).toHaveAccessibleDescription(
    "It leaves the Pay groups tab. To restore it, turn on Show Archived.",
  );
});

it("takes another first sentence and more effects, opened from elsewhere", async () => {
  function PayGroup() {
    const [asking, setAsking] = useState(false);
    const menu = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={menu} onClick={() => setAsking(true)}>
          Actions
        </button>
        <ArchiveDialog
          noun={{ one: "Pay group", many: "Pay groups", a: "a", it: "it" }}
          name="Monthly"
          leaves="It leaves the Pay groups tab."
          effects="It discards its 2 Draft Schedules."
          open={asking}
          onOpenChange={setAsking}
          opener={menu}
          {...archiving}
        />
      </>
    );
  }
  render(<PayGroup />);
  expect(
    screen.queryByRole("button", { name: "Archive" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Actions" }));

  const asked = screen.getByRole("dialog", { name: "Archive Monthly?" });
  expect(asked).toHaveAccessibleDescription(
    "It leaves the Pay groups tab. It discards its 2 Draft Schedules. To restore it, turn on Show Archived under Filter.",
  );
  fireEvent.keyDown(asked, { key: "Escape" });
  expect(asked).not.toBeInTheDocument();
  await vi.waitFor(() =>
    expect(screen.getByRole("button", { name: "Actions" })).toHaveFocus(),
  );
});

it("says what not doing it leaves, where Cancel is the action", () => {
  render(
    <ConfirmDialog
      trigger={<Button>Cancel request</Button>}
      verb="Cancel"
      record="this File request"
      text="You can’t undo this."
      dismiss="Keep it open"
      running={false}
      renderForm={(props) => <form {...props} />}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
  expect(
    screen.getByRole("dialog", { name: "Cancel this File request?" }),
  ).toBeVisible();
  expect(screen.getAllByRole("button", { name: "Cancel" })).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "Keep it open" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("asks in the App's own question, where its verb and record don't make one", () => {
  render(
    <ConfirmDialog
      trigger={<Button>Answer</Button>}
      verb="Recall Transfer"
      title="Was this meant for Acme?"
      text="You can’t undo this."
      running={false}
      renderForm={(props) => <form {...props} />}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Answer" }));

  expect(
    screen.getByRole("dialog", { name: "Was this meant for Acme?" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Recall Transfer" }),
  ).toBeInTheDocument();
});
