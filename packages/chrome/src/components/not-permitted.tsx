/**
 * What a User who isn't an Administrator sees in place of any page of an App
 * only Administrators can use (ADR 0004): the Shell hides the App from them,
 * but their Session for the App and the Shell's can disagree about their
 * roles. `app` is the App's label.
 */
export function NotPermitted({ app }: { app: string }) {
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>Not permitted</title>
      <h1>Not permitted</h1>
      <p>{`Only Administrators can use ${app}.`}</p>
    </main>
  );
}
