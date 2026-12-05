export function meta() {
  return [{ title: "Service" }];
}

/** Service's only page, for now: just its heading. */
export default function Service() {
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Service</h1>
    </main>
  );
}
