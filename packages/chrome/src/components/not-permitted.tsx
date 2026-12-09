/**
 * What a User sees in place of any page of a gated App FGA says they may
 * not view (ADR 0036), reached by its address: the Shell hides the App from
 * them. `app` is the App's label, and `reason` the line saying why; without
 * one, it says only Administrators can use the App (Access, Service).
 */
export function NotPermitted({
  app,
  reason = `Only Administrators can use ${app}.`,
}: {
  app: string;
  reason?: string;
}) {
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>Not permitted</title>
      <h1>Not permitted</h1>
      <p>{reason}</p>
    </main>
  );
}
