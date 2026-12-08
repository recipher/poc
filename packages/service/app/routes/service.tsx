import { Link } from "react-router";

export function meta() {
  return [{ title: "Service" }];
}

/** Service's index: its heading, and the way to the Trails. */
export default function Service() {
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Service</h1>
      <Link to="/trails" className="self-start underline underline-offset-4">
        Trails
      </Link>
    </main>
  );
}
