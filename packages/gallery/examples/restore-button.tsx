import { RestoreButton } from "@poc/ui/patterns/restore-button";
import { useState } from "react";

export function Ready() {
  const [restored, setRestored] = useState(false);
  const [saving, setSaving] = useState(false);
  return (
    <section aria-label="Ana Silva" tabIndex={-1} className="outline-none">
      {restored ? (
        <p>Restored</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSaving(true);
            setTimeout(() => setRestored(true), 200);
          }}
        >
          <RestoreButton saving={saving} />
        </form>
      )}
    </section>
  );
}

export function Saving() {
  return <RestoreButton saving />;
}
