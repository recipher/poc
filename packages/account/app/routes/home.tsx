import { Button } from "@poc/ui/components/button";

export function meta() {
  return [{ title: "Account" }];
}

export default function Home() {
  return (
    <main className="flex min-h-svh flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-semibold">Account</h1>
      <Button>Button</Button>
    </main>
  );
}
