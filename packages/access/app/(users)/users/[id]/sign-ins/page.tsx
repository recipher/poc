"use client";

import { Badge } from "@poc/ui/components/badge";
import { Pager } from "@poc/ui/components/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { formatDateTime } from "../../../../lib/format";
import { signInsQuery } from "../../../../lib/queries";
import {
  signInsSearchFor,
  useListSearch,
  useSignInsPage,
  useUserId,
} from "../../../../lib/search";
import type { SignIn } from "../../../../lib/sign-ins";

/**
 * A User's Sign-ins tab, at `/users/<user_id>`, their first tab, and at
 * its old address, `/users/<user_id>/sign-ins`, under the header
 * their page's layout gives them: their Sign-ins, newest first, ten to a
 * page, from Auth0's logs through Access's API. Fetched afresh each time it
 * opens, as every query is once it's been shown (nothing is fresh for
 * long). Its page is `sign-ins-page`, which only its own Pager sets, so the
 * list's `page` beside it stays put.
 */
export default function UserSignInsPage() {
  const id = useUserId();
  const listSearch = useListSearch();
  const pathname = usePathname();
  const { data, error } = useQuery(signInsQuery(id, useSignInsPage()));

  if (error) {
    return (
      <p role="alert" className="text-destructive">
        Couldn’t load sign-ins: {error.message}
      </p>
    );
  }
  if (!data) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading sign-ins…
      </p>
    );
  }
  if (data.signIns.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          No sign-ins in the time Auth0 keeps them
        </p>
        <Retention />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>Outcome</TableHead>
            <TableHead>App</TableHead>
            <TableHead>Where from</TableHead>
            <TableHead>Browser</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.signIns.map((signIn) => (
            <TableRow key={signIn.id}>
              <TableCell>{formatDateTime(signIn.at)}</TableCell>
              <TableCell>
                <Outcome signIn={signIn} />
              </TableCell>
              <TableCell>{signIn.app}</TableCell>
              <TableCell>
                <WhereFrom signIn={signIn} />
              </TableCell>
              <TableCell className="whitespace-normal">
                {signIn.browser}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager
        page={data.page}
        pages={data.pages}
        label="Sign-ins pages"
        // Previous and Next keep the list's search, so it doesn't reset.
        href={(to) => pathname + signInsSearchFor(listSearch, to)}
        renderLink={(props) => <Link scroll={false} {...props} />}
      />
      <Retention />
    </div>
  );
}

/** How long Auth0 keeps them, said with or without any to show. */
function Retention() {
  return (
    <p className="text-sm text-muted-foreground">
      Auth0 keeps sign-ins for 30 days
    </p>
  );
}

/** Succeeded, or a red Failed badge beside Auth0's reason. */
function Outcome({ signIn }: { signIn: SignIn }) {
  if (signIn.succeeded) return "Succeeded";
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge variant="destructive">Failed</Badge>
      {signIn.reason && (
        <span className="whitespace-normal">{signIn.reason}</span>
      )}
    </span>
  );
}

/** The IP address, with the place under it, or whichever Auth0 knows. */
function WhereFrom({ signIn }: { signIn: SignIn }) {
  return (
    <span className="flex flex-col">
      {signIn.ip && <span>{signIn.ip}</span>}
      {signIn.place && (
        <span className="text-muted-foreground">{signIn.place}</span>
      )}
    </span>
  );
}
