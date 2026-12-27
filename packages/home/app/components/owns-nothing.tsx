/** For a User with neither an Account nor a Worker: nothing to show, calmly. */
export function OwnsNothing({ name }: { name: string | undefined }) {
  return (
    <section className="flex max-w-lg flex-col gap-2 py-6">
      <p className="text-xl font-medium tracking-tight">
        {name ? `Hello, ${name}.` : "Hello."}
      </p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        You don’t have access to any Workers or Accounts yet. When an
        Administrator or Account Owner adds you, your overview will appear here.
      </p>
    </section>
  );
}
