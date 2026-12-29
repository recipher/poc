import { Greeting } from "./greeting";

export function OwnsNothing({ name }: { name: string | undefined }) {
  return (
    <Greeting name={name}>
      <p className="text-sm leading-relaxed text-muted-foreground">
        You don’t have access to any Workers or Accounts yet. When an
        Administrator or Account Owner adds you, your overview will appear here.
      </p>
    </Greeting>
  );
}
