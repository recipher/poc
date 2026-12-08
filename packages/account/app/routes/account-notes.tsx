/**
 * The Account's Notes tab, at the Account's own address. Its section keeps
 * `id="notes"`, so `#notes` opens it.
 */
export default function AccountNotes() {
  return (
    <section id="notes">
      <h3 className="text-lg font-semibold">Notes</h3>
      <p className="text-sm text-muted-foreground">No notes yet.</p>
    </section>
  );
}
