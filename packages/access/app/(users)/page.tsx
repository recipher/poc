"use client";

/** Access's `/`, where its entry lands: the list, with no User selected. */
export default function NoUserSelected() {
  return (
    <>
      <title>Users</title>
      <p className="text-sm text-muted-foreground">Select a User</p>
    </>
  );
}
