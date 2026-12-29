"use client";

import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import Link from "next/link";

import { listHref } from "../lib/users";

export function AllUsersLink({ search }: { search: string }) {
  return (
    <Link
      href={listHref(search)}
      aria-label="All Users"
      className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}
