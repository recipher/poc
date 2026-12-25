/** For a User who owns nothing: there's nothing they can create. */
export function OwnsNothing({ name }: { name: string | undefined }) {
  return (
    <section className="flex flex-col gap-1">
      <p className="text-lg">{name ? `Hello, ${name}.` : "Hello."}</p>
      <p className="text-muted-foreground">
        You don’t own any Workers or Accounts yet.
      </p>
    </section>
  );
}
