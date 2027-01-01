import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";

import { ProfileSplit } from "../components/profile-split";
import { RestoreButton } from "./restore-button";

beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

function Archived({ onSent = () => {} }: { onSent?: (sent: object) => void }) {
  const [saving, setSaving] = useState(false);
  const [archived, setArchived] = useState(true);
  return (
    <section tabIndex={-1} aria-label="Ana Silva">
      {archived && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const { submitter } = event.nativeEvent as SubmitEvent;
            onSent(
              Object.fromEntries(new FormData(event.currentTarget, submitter)),
            );
            setSaving(true);
          }}
        >
          <RestoreButton saving={saving} />
        </form>
      )}
      <button
        onClick={() => {
          setSaving(false);
          setArchived(false);
        }}
      >
        Works
      </button>
      <button onClick={() => setSaving(false)}>Fails</button>
    </section>
  );
}

const button = () => screen.queryByRole("button", { name: "Restore" });
const record = () => screen.getByRole("region", { name: "Ana Silva" });

function restore(onSent?: (sent: object) => void) {
  render(<Archived onSent={onSent} />);
  button()!.focus();
  fireEvent.click(button()!);
}

it("restores without asking, and is disabled while it saves", () => {
  const onSent = vi.fn();
  restore(onSent);

  expect(onSent).toHaveBeenCalledWith({ intent: "restore" });
  expect(button()).toBeDisabled();
  expect(record()).toHaveFocus();
});

it("leaves focus on the record once it's restored", () => {
  restore();
  fireEvent.click(screen.getByRole("button", { name: "Works" }));

  expect(button()).not.toBeInTheDocument();
  expect(record()).toHaveFocus();
});

it("takes focus back if it fails, unless the User has moved it", () => {
  restore();
  fireEvent.click(screen.getByRole("button", { name: "Fails" }));
  expect(button()).toHaveFocus();

  fireEvent.click(button()!);
  const other = screen.getByRole("button", { name: "Fails" });
  other.focus();
  fireEvent.click(other);
  expect(other).toHaveFocus();
});

it("leaves focus on the profile of a record with a page to itself", () => {
  const page = (saving: boolean) => (
    <ProfileSplit
      label="Worker"
      profile={<RestoreButton saving={saving} />}
      children={null}
    />
  );
  const { rerender } = render(page(false));
  button()!.focus();
  rerender(page(true));

  expect(screen.getByRole("complementary", { name: "Worker" })).toHaveFocus();
});
