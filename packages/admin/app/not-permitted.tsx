/**
 * What a User who isn't an Administrator sees in place of any Admin page
 * (ADR 0004): the Shell hides Admin from them, but their Admin Session and
 * the Shell's can disagree about their roles.
 */
export function NotPermitted() {
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>Not permitted</title>
      <h1>Not permitted</h1>
      <p>Only Administrators can use Admin.</p>
    </main>
  );
}
