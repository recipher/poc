/** What greets a User with neither an Account nor a Worker, above `children`. */
export function Greeting({
  name,
  children,
}: {
  name: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <section className="flex max-w-lg flex-col gap-2 py-6">
      <p className="text-xl font-medium tracking-tight">
        {name ? `Hello, ${name}.` : "Hello."}
      </p>
      {children}
    </section>
  );
}
