import { ThemeScript } from "@poc/chrome/components/theme-script";
import { BridgeFallback, frameData } from "@poc/frame/next.server";

import { connection } from "next/server";

import "@poc/ui/globals.css";
import { frame } from "./frame";
import { ShellLink } from "./shell-link";

/**
 * Admin's root layout, rendered on the server for every page (ADR 0008),
 * which are client components below it. Its scripts stay here: React warns
 * about a script a client component creates.
 */
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Rendered per request, never prerendered at build: the Shell's origin
  // comes from this server's environment.
  await connection();
  const { shellOrigin, bridgeFallback } = frameData(frame);
  return (
    // The theme script sets its class and color-scheme before hydration.
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <ThemeScript />
        <BridgeFallback script={bridgeFallback} />
      </head>
      <body>
        <ShellLink shellOrigin={shellOrigin} />
        {children}
      </body>
    </html>
  );
}
