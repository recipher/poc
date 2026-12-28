"use client";

import { ShellLink } from "@poc/frame/next";

import type { numbered } from "../lib/record-links";
import { useShellOrigin } from "./signed-in";

/**
 * Links to records in other Apps, by `numbered`'s labels, as Access has no
 * Copies to name them from (ADR 0017).
 */
export function RecordLinks({ links }: { links: ReturnType<typeof numbered> }) {
  const shellOrigin = useShellOrigin();
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map(({ app, to, label }) => (
        <li key={`${app}${to}`}>
          <ShellLink
            shellOrigin={shellOrigin}
            app={app}
            to={to}
            className="underline underline-offset-2"
          >
            {label}
          </ShellLink>
        </li>
      ))}
    </ul>
  );
}
