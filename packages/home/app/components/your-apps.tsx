import { ShellLink } from "@poc/frame/react-router";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@poc/ui/components/card";

/** What each App's card on a non-Administrator's Home says. */
const cards = {
  worker: { title: "Workers", description: "See the Workers you can view." },
  account: {
    title: "Accounts",
    description: "See the Accounts you can view.",
  },
};

/** An App with a card. */
type CardApp = keyof typeof cards;

/** A card for each App the User can see, the whole card linking to its `/`. */
export function AppCards({ apps }: { apps: readonly CardApp[] }) {
  return (
    <section aria-label="Your Apps" className="grid gap-4 sm:grid-cols-2">
      {apps.map((app) => (
        <ShellLink
          key={app}
          app={app}
          to="/"
          className="group/link rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Card className="h-full transition-colors group-hover/link:bg-muted/50">
            <CardHeader>
              <CardTitle>
                <h2>{cards[app].title}</h2>
              </CardTitle>
              <CardDescription>{cards[app].description}</CardDescription>
            </CardHeader>
          </Card>
        </ShellLink>
      ))}
    </section>
  );
}
