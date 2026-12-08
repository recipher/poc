// PROTOTYPE: the Account's details are in its page's header (Worker's
// variant E), so this tab is just its Notes.

/** The Account's Notes tab, at the Account's own address. */
export default function AccountNotes() {
  return (
    <section id="notes">
      <h3 className="sr-only">Notes</h3>
      <p className="text-sm text-muted-foreground">No notes yet.</p>
    </section>
  );
}
