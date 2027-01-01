"use client";

import { UsersIcon } from "@heroicons/react/20/solid";
import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { userNoun } from "../lib/noun";

export default function NoUserChosen() {
  return (
    <>
      <title>Users</title>
      <NothingChosen icon={UsersIcon} noun={userNoun} />
    </>
  );
}
