import { OwnerChangeDialog } from "@poc/ui/patterns/owner-change-dialog";

function nothing() {}

/** Closed, it draws nothing: a form’s submission opens it. */
export function Open() {
  return (
    <OwnerChangeDialog
      emails={{ old: "kenji@example.com", new: "aisha@example.com" }}
      onChoose={nothing}
      onCancel={nothing}
    />
  );
}
