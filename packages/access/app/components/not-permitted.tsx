/**
 * What a User who isn't an Administrator sees in place of any Access page
 * (ADR 0004): the Shell hides Access from them, but their Access Session and
 * the Shell's can disagree about their roles.
 */
export function NotPermitted() {
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>Not permitted</title>
      <h1>Not permitted</h1>
      <p>Only Administrators can use Access.</p>
    </main>
  );
}
