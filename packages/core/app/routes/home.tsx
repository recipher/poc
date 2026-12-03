import { Button } from "@poc/ui/components/button";

export function meta() {
  return [{ title: "Core" }];
}

export default function Home() {
  return (
    <div className="flex flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-semibold">Core</h1>
      <Button>Button</Button>
    </div>
  );
}
