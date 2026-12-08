"use client";

// PROTOTYPE (wayfinder #333), throwaway: lives only on
// prototype/333-administrators. Three variants of making, listing and
// removing Administrators in Access, switched by ?variant=A|B|C. Users and
// Administrators are fake and held in memory: nothing reaches Auth0 or FGA.
// You are signed in as Alice Martin, an Administrator.

import {
  PlusIcon,
  ShieldCheckIcon,
  ShieldExclamationIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { PrototypeSwitcher } from "@poc/ui/components/prototype-switcher";
import { Switch } from "@poc/ui/components/switch";
import { cn } from "@poc/ui/lib/utils";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toastSuccess } from "@poc/ui/components/sonner";

interface FakeUser {
  id: string;
  name: string;
  email: string;
  owns: string[];
}

const fakeUsers: FakeUser[] = [
  { id: "u1", name: "Alice Martin", email: "alice@recipher.co.uk", owns: [] },
  { id: "u2", name: "Bob Okafor", email: "bob@recipher.co.uk", owns: [] },
  {
    id: "u3",
    name: "Sanne Visser",
    email: "sannevisser@recipher.co.uk",
    owns: ["Worker: Sanne Visser"],
  },
  {
    id: "u4",
    name: "Priya Shah",
    email: "priyashah@recipher.co.uk",
    owns: ["Account: Acme", "Account: Northwind"],
  },
  {
    id: "u5",
    name: "Robert Fugui",
    email: "robertfugui@recipher.co.uk",
    owns: ["Worker: Robert Fugui", "Account: Harbour Property Group"],
  },
  { id: "u6", name: "Tom Hughes", email: "tomhughes@recipher.co.uk", owns: [] },
];

const you = fakeUsers[0]!;

/** `platform:poc#administrator`, by email, with when the tuple was written. */
const initialAdministrators: Record<string, string> = {
  "alice@recipher.co.uk": "2 Dec 2026",
  "bob@recipher.co.uk": "2 Dec 2026",
  // An email with no Auth0 User: FGA holds it, Auth0 doesn't.
  "ops@recipher.co.uk": "5 Dec 2026",
};

const variants = [
  { key: "A", label: "On the User's page" },
  { key: "B", label: "An Administrators list" },
  { key: "C", label: "A Permissions tab" },
];

type Admins = Record<string, string>;

interface Props {
  admins: Admins;
  grant: (email: string) => void;
  revoke: (email: string) => void;
}

export default function AdministratorsPrototype() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const variant = params.get("variant") ?? "A";
  const [admins, setAdmins] = useState<Admins>(initialAdministrators);

  const grant = (email: string) => {
    const key = email.trim().toLowerCase();
    setAdmins((a) => ({ ...a, [key]: "8 Dec 2026" }));
    toastSuccess(`Made ${nameOf(key)} an Administrator`);
  };
  const revoke = (email: string) => {
    setAdmins((a) => {
      const next = { ...a };
      delete next[email];
      return next;
    });
    toastSuccess(`${nameOf(email)} is no longer an Administrator`);
  };
  const props = { admins, grant, revoke };

  return (
    <>
      {variant === "A" && <VariantA {...props} />}
      {variant === "B" && <VariantB {...props} />}
      {variant === "C" && <VariantC {...props} />}
      <StateDump admins={admins} />
      <PrototypeSwitcher
        controls={[{ param: "variant", options: variants, current: variant }]}
        onChange={(param, key) => {
          const next = new URLSearchParams(params);
          next.set(param, key);
          router.replace(`${pathname}?${next}`, { scroll: false });
        }}
      />
    </>
  );
}

function nameOf(email: string) {
  return fakeUsers.find((u) => u.email === email)?.name ?? email;
}

function AdminBadge() {
  return (
    <Badge variant="secondary">
      <ShieldCheckIcon aria-hidden className="size-3" />
      Administrator
    </Badge>
  );
}

/** What FGA would hold, so each action's effect can be seen. */
function StateDump({ admins }: { admins: Admins }) {
  return (
    <pre className="fixed right-4 bottom-16 z-40 max-w-sm rounded-md bg-muted/90 p-3 text-xs shadow">
      {"FGA platform:poc#administrator\n"}
      {Object.keys(admins)
        .map((e) => `  user:${e}`)
        .join("\n")}
    </pre>
  );
}

/** The master-detail frame the variants share, as Access's pages have. */
function MasterDetail({
  list,
  detail,
}: {
  list: React.ReactNode;
  detail: React.ReactNode;
}) {
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6">
        {list}
      </section>
      <section className="min-w-0 flex-1">{detail}</section>
    </main>
  );
}

function UserRow({
  user,
  active,
  onClick,
  badge,
}: {
  user: FakeUser;
  active: boolean;
  onClick: () => void;
  badge?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-muted",
        active && "bg-muted",
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{user.name}</span>
        <span className="truncate text-sm text-muted-foreground">
          {user.email}
        </span>
      </span>
      {badge}
    </button>
  );
}

function Fields({ user }: { user: FakeUser }) {
  return (
    <dl className="grid max-w-xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
      <dt className="text-muted-foreground">Name</dt>
      <dd>{user.name}</dd>
      <dt className="text-muted-foreground">Email</dt>
      <dd>{user.email}</dd>
      <dt className="text-muted-foreground">Blocked</dt>
      <dd>No</dd>
    </dl>
  );
}

const selfRefusal =
  "You can’t remove yourself as an Administrator. Ask another Administrator to.";

/** Confirms removing an Administrator, or says you can't remove yourself. */
function RemoveDialog({
  email,
  open,
  onOpenChange,
  revoke,
}: {
  email: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revoke: (email: string) => void;
}) {
  const yourself = email === you.email;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {yourself
              ? "Can’t remove yourself"
              : `Remove ${nameOf(email)} as an Administrator?`}
          </DialogTitle>
          <DialogDescription>
            {yourself
              ? selfRefusal
              : "From their next page, they see only what they Own. Access, Service and Holidays disappear from their navigation."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{yourself ? "Close" : "Cancel"}</Button>
          </DialogClose>
          {!yourself && (
            <Button
              variant="destructive"
              onClick={() => {
                revoke(email);
                onOpenChange(false);
              }}
            >
              Remove
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Confirms making a User an Administrator. */
function GrantDialog({
  email,
  open,
  onOpenChange,
  grant,
}: {
  email: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grant: (email: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Make {nameOf(email)} an Administrator?</DialogTitle>
          <DialogDescription>
            They’ll see and do everything: every Worker and Account, Access,
            Service and Holidays, and they can make and remove Administrators.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            onClick={() => {
              grant(email);
              onOpenChange(false);
            }}
          >
            Make Administrator
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Variant A: on the User's page ─────────────────────────────────────────
// The Administrator badge in the list and the User's header, and Make or
// Remove Administrator in the header beside Block. The list filters to
// Administrators. Only an Auth0 User can be made one; an Administrator by
// email alone (made by the script) shows under the filter, unclickable.

function VariantA({ admins, grant, revoke }: Props) {
  const [selected, setSelected] = useState(fakeUsers[1]!.id);
  const [onlyAdmins, setOnlyAdmins] = useState(false);
  const [dialog, setDialog] = useState<"grant" | "remove" | null>(null);
  const user = fakeUsers.find((u) => u.id === selected)!;
  const isAdmin = !!admins[user.email];
  const shown = onlyAdmins
    ? fakeUsers.filter((u) => admins[u.email])
    : fakeUsers;
  const emailOnly = Object.keys(admins).filter(
    (e) => !fakeUsers.some((u) => u.email === e),
  );

  return (
    <MasterDetail
      list={
        <>
          <header className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold">Users</h1>
            <Button size="sm">
              <PlusIcon aria-hidden className="size-4" />
              Invite
            </Button>
          </header>
          <div className="flex gap-1 rounded-md bg-muted p-1 text-sm">
            {[
              ["All", false],
              ["Administrators", true],
            ].map(([label, value]) => (
              <button
                key={String(label)}
                type="button"
                onClick={() => setOnlyAdmins(value as boolean)}
                className={cn(
                  "flex-1 rounded px-2 py-1",
                  onlyAdmins === value && "bg-background shadow-sm",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <ul className="flex flex-col gap-1">
            {shown.map((u) => (
              <li key={u.id}>
                <UserRow
                  user={u}
                  active={u.id === selected}
                  onClick={() => setSelected(u.id)}
                  badge={admins[u.email] && <AdminBadge />}
                />
              </li>
            ))}
            {onlyAdmins &&
              emailOnly.map((e) => (
                <li
                  key={e}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                >
                  <span className="flex flex-col">
                    <span className="font-medium">{e}</span>
                    <span className="text-muted-foreground">No User yet</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${e}`}
                    onClick={() => revoke(e)}
                  >
                    <TrashIcon aria-hidden className="size-4" />
                  </Button>
                </li>
              ))}
          </ul>
        </>
      }
      detail={
        <article className="flex flex-col gap-4">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold">{user.name}</h2>
              {isAdmin && <AdminBadge />}
            </div>
            <div className="flex gap-2">
              {isAdmin ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDialog("remove")}
                >
                  <ShieldExclamationIcon aria-hidden className="size-4" />
                  Remove Administrator
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDialog("grant")}
                >
                  <ShieldCheckIcon aria-hidden className="size-4" />
                  Make Administrator
                </Button>
              )}
              <Button variant="outline" size="sm">
                Block
              </Button>
            </div>
          </header>
          <Fields user={user} />
          <GrantDialog
            email={user.email}
            open={dialog === "grant"}
            onOpenChange={(o) => setDialog(o ? "grant" : null)}
            grant={grant}
          />
          <RemoveDialog
            email={user.email}
            open={dialog === "remove"}
            onOpenChange={(o) => setDialog(o ? "remove" : null)}
            revoke={revoke}
          />
        </article>
      }
    />
  );
}

// ─── Variant B: an Administrators list of its own ──────────────────────────
// Users and Administrators are two lists, switched at the top of the column.
// The Administrators list is FGA's Read of `platform:poc#administrator`,
// named from Auth0 where a User has the email. Add takes any email, User or
// not. The User's page only shows the badge, linking here.

function VariantB({ admins, grant, revoke }: Props) {
  const [list, setList] = useState<"users" | "admins">("admins");
  const [selected, setSelected] = useState(fakeUsers[1]!.id);
  const [email, setEmail] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const user = fakeUsers.find((u) => u.id === selected)!;

  const listTabs = (
    <nav className="flex gap-6 border-b text-sm">
      {(
        [
          ["users", "Users"],
          ["admins", "Administrators"],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => setList(key)}
          className={cn(
            "-mb-px border-b-2 border-transparent pb-2",
            list === key && "border-foreground font-medium",
          )}
        >
          {label}
        </button>
      ))}
    </nav>
  );

  if (list === "admins") {
    return (
      <main className="flex min-h-svh flex-col gap-6 p-6">
        <div className="flex max-w-3xl flex-col gap-4">
          {listTabs}
          <h1 className="text-2xl font-semibold">Administrators</h1>
          <p className="text-sm text-muted-foreground">
            Administrators see and do everything, in every App. Add anyone by
            email: if they have no User yet, they’re an Administrator from their
            first sign-in.
          </p>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!email.includes("@")) return;
              grant(email);
              setEmail("");
            }}
          >
            <Input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="max-w-sm"
            />
            <Button type="submit">
              <PlusIcon aria-hidden className="size-4" />
              Add Administrator
            </Button>
          </form>
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 font-normal">Name</th>
                <th className="py-2 font-normal">Email</th>
                <th className="py-2 font-normal">Since</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {Object.entries(admins).map(([e, since]) => {
                const u = fakeUsers.find((f) => f.email === e);
                const yourself = e === you.email;
                return (
                  <tr key={e} className="border-b">
                    <td className="py-2">
                      {u ? (
                        <button
                          type="button"
                          className="underline-offset-2 hover:underline"
                          onClick={() => {
                            setSelected(u.id);
                            setList("users");
                          }}
                        >
                          {u.name}
                        </button>
                      ) : (
                        <span className="text-muted-foreground">
                          No User yet
                        </span>
                      )}
                      {yourself && (
                        <Badge variant="outline" className="ml-2">
                          You
                        </Badge>
                      )}
                    </td>
                    <td className="py-2">{e}</td>
                    <td className="py-2 text-muted-foreground">{since}</td>
                    <td className="py-2 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={yourself}
                        title={yourself ? selfRefusal : undefined}
                        onClick={() => setRemoving(e)}
                      >
                        <TrashIcon aria-hidden className="size-4" />
                        Remove
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <RemoveDialog
            email={removing ?? ""}
            open={!!removing}
            onOpenChange={(o) => !o && setRemoving(null)}
            revoke={revoke}
          />
        </div>
      </main>
    );
  }

  return (
    <MasterDetail
      list={
        <>
          {listTabs}
          <ul className="flex flex-col gap-1">
            {fakeUsers.map((u) => (
              <li key={u.id}>
                <UserRow
                  user={u}
                  active={u.id === selected}
                  onClick={() => setSelected(u.id)}
                />
              </li>
            ))}
          </ul>
        </>
      }
      detail={
        <article className="flex flex-col gap-4">
          <header className="flex items-center gap-2">
            <h2 className="text-xl font-semibold">{user.name}</h2>
            {admins[user.email] && (
              <button type="button" onClick={() => setList("admins")}>
                <AdminBadge />
              </button>
            )}
          </header>
          <Fields user={user} />
        </article>
      }
    />
  );
}

// ─── Variant C: a Permissions tab on the User's page ───────────────────────
// Beside Details and Sign-ins, a third tab says everything FGA gives the
// User: Administrator as a switch, and what they Own, read-only, linking to
// it. Only an Auth0 User can be made one. No list of Administrators beyond a
// count on the tab's switch.

function VariantC({ admins, grant, revoke }: Props) {
  const [selected, setSelected] = useState(fakeUsers[3]!.id);
  const [tab, setTab] = useState<"details" | "permissions">("permissions");
  const [dialog, setDialog] = useState<"grant" | "remove" | null>(null);
  const user = fakeUsers.find((u) => u.id === selected)!;
  const isAdmin = !!admins[user.email];
  const yourself = user.id === you.id;
  const others = Object.keys(admins).filter((e) => e !== user.email).length;

  return (
    <MasterDetail
      list={
        <>
          <h1 className="text-2xl font-semibold">Users</h1>
          <ul className="flex flex-col gap-1">
            {fakeUsers.map((u) => (
              <li key={u.id}>
                <UserRow
                  user={u}
                  active={u.id === selected}
                  onClick={() => setSelected(u.id)}
                  badge={admins[u.email] && <AdminBadge />}
                />
              </li>
            ))}
          </ul>
        </>
      }
      detail={
        <article className="flex flex-col gap-4">
          <header className="flex items-center gap-2">
            <h2 className="text-xl font-semibold">{user.name}</h2>
          </header>
          <nav className="flex gap-6 border-b text-sm">
            {(
              [
                ["details", "Details"],
                ["sign-ins", "Sign-ins"],
                ["permissions", "Permissions"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => key !== "sign-ins" && setTab(key)}
                className={cn(
                  "-mb-px border-b-2 border-transparent pb-2",
                  tab === key && "border-foreground font-medium",
                )}
              >
                {label}
              </button>
            ))}
          </nav>
          {tab === "details" ? (
            <Fields user={user} />
          ) : (
            <div className="flex max-w-xl flex-col gap-6">
              <section className="flex items-start justify-between gap-6 rounded-md border p-4">
                <div className="flex flex-col gap-1">
                  <h3 className="font-medium">Administrator</h3>
                  <p className="text-sm text-muted-foreground">
                    Sees and does everything, in every App, and makes and
                    removes Administrators.{" "}
                    {isAdmin
                      ? `${others} other Administrator${others === 1 ? "" : "s"}.`
                      : `There are ${others} Administrators.`}
                  </p>
                  {yourself && (
                    <p className="text-sm text-muted-foreground">
                      {selfRefusal}
                    </p>
                  )}
                </div>
                <Switch
                  checked={isAdmin}
                  disabled={yourself}
                  aria-label="Administrator"
                  onCheckedChange={(on) => setDialog(on ? "grant" : "remove")}
                />
              </section>
              <section className="flex flex-col gap-2">
                <h3 className="font-medium">Owns</h3>
                {isAdmin ? (
                  <p className="text-sm text-muted-foreground">
                    As an Administrator, they see every Worker and Account.
                  </p>
                ) : user.owns.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nothing: they see no Workers or Accounts.
                  </p>
                ) : (
                  <ul className="list-disc pl-5 text-sm">
                    {user.owns.map((o) => (
                      <li key={o} className="underline underline-offset-2">
                        {o}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  Ownership comes from the Worker’s or Account’s email, and
                  changes there.
                </p>
              </section>
            </div>
          )}
          <GrantDialog
            email={user.email}
            open={dialog === "grant"}
            onOpenChange={(o) => setDialog(o ? "grant" : null)}
            grant={grant}
          />
          <RemoveDialog
            email={user.email}
            open={dialog === "remove"}
            onOpenChange={(o) => setDialog(o ? "remove" : null)}
            revoke={revoke}
          />
        </article>
      }
    />
  );
}
