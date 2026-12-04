"use client";

import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { SearchInput } from "@poc/ui/components/search-input";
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
import { useRouter, useSearchParams } from "next/navigation";

import { formatDateTime, yesNo } from "../lib/format";
import { usersQuery } from "../lib/queries";
import { pageOf, userHref, usersHref } from "../lib/users";
import { Invite } from "../components/invite";

/**
 * The list of Users: `/users?q=<search>&page=<n>`, 50 to a page. The search
 * and page live in the address, so in the Shell URL too, and survive a
 * reload, Back and Forward.
 */
export default function UsersPage() {
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const page = pageOf(params.get("page"));
  const router = useRouter();
  const { data, error } = useQuery(usersQuery({ q, page }));

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <title>Users</title>
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Users</h1>
        <Invite />
      </header>
      <SearchInput
        label="Search Users"
        placeholder="Name or email"
        value={q}
        className="max-w-sm"
        // Each search starts at its first page, and replaces the history
        // entry, so each keystroke isn't a step back.
        onSearch={(query) =>
          router.replace(usersHref({ q: query.trim(), page: 1 }))
        }
      />
      {error ? (
        <p role="alert" className="text-destructive">
          Couldn’t load Users: {error.message}
        </p>
      ) : !data ? (
        <p role="status" className="text-muted-foreground">
          Loading Users…
        </p>
      ) : data.users.length === 0 ? (
        <p className="text-muted-foreground">No Users match ‘{q}’.</p>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Blocked</TableHead>
                <TableHead>Last sign-in</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <Link
                      href={userHref(user.id)}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {user.name || user.id}
                    </Link>
                  </TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>
                    {user.blocked ? (
                      <Badge variant="destructive">{yesNo(true)}</Badge>
                    ) : (
                      yesNo(false)
                    )}
                  </TableCell>
                  <TableCell>{formatDateTime(user.lastSignIn)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pages q={q} page={data.page} pages={data.pages} />
        </>
      )}
    </main>
  );
}

/** Previous and Next, as links, so each page is a step in the history. */
function Pages({ q, page, pages }: { q: string; page: number; pages: number }) {
  return (
    <nav aria-label="Pages" className="flex items-center gap-3">
      <PageLink label="Previous page" q={q} page={page - 1} pages={pages}>
        Previous
      </PageLink>
      <span className="text-sm text-muted-foreground">
        Page {page} of {pages}
      </span>
      <PageLink label="Next page" q={q} page={page + 1} pages={pages}>
        Next
      </PageLink>
    </nav>
  );
}

function PageLink({
  label,
  q,
  page,
  pages,
  children,
}: {
  label: string;
  q: string;
  page: number;
  pages: number;
  children: React.ReactNode;
}) {
  if (page < 1 || page > pages) {
    return (
      <Button variant="outline" size="sm" disabled aria-label={label}>
        {children}
      </Button>
    );
  }
  return (
    <Button variant="outline" size="sm" asChild>
      <Link href={usersHref({ q, page })} aria-label={label}>
        {children}
      </Link>
    </Button>
  );
}
