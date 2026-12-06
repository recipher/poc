import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Spinner } from "@poc/ui/components/spinner";
import { useEffect, useState } from "react";

import type { User } from "./user-menu";

/**
 * A page's Impersonation (ADR 0015), as `@poc/auth`'s middleware hands it
 * on: whether "Sign in as…" is offered, and the Impersonator while one is
 * running, when the page's User is the Impersonated User.
 */
export type Impersonation = { offered: boolean; impersonator?: User };

/** A listed User, as `@poc/auth`'s list route answers with them. */
export type ImpersonationCandidate =
  | { email: string; name: string; choosable: true }
  | {
      email: string;
      choosable: false;
      reason: "not in the dev tenant" | "blocked" | "that's you";
    };

/** `@poc/auth`'s routes: `GET` lists, `POST` starts. */
const impersonationPath = "/auth/impersonation";
const switchBackPath = "/auth/impersonation/end";

export const startForm = "impersonate";
export const switchBackForm = "switch-back";

/**
 * The forms the user menu's Impersonation controls submit, beside the
 * sign-out form in the header, for the same reasons: the menu, sheet and
 * dialog are portaled, and `target="_top"` takes a Bridged Shell's out of
 * the Bridge's frame. Only the one that applies is there.
 */
export function ImpersonationForms({
  impersonation,
}: {
  impersonation: Impersonation | undefined;
}) {
  return (
    <>
      {impersonation?.offered && (
        <form
          id={startForm}
          method="post"
          action={impersonationPath}
          target="_top"
        />
      )}
      {impersonation?.impersonator && (
        <form
          id={switchBackForm}
          method="post"
          action={switchBackPath}
          target="_top"
        >
          <input type="hidden" name="returnTo" />
        </form>
      )}
    </>
  );
}

/**
 * Switching back's button's `onClick`: notes the page it's on in the form,
 * just before it submits. Read then, since the Shell follows its App's
 * Location behind React's back.
 */
export function rememberPage(event: React.MouseEvent<HTMLButtonElement>) {
  const returnTo = event.currentTarget.form?.elements.namedItem("returnTo");
  if (returnTo instanceof HTMLInputElement) {
    returnTo.value = window.location.href;
  }
}

type Listing =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "loaded"; users: ImpersonationCandidate[] };

/**
 * "Sign in as…": the Users that may be impersonated. Choosing one submits
 * the start form; one that can't be chosen is disabled, saying why.
 */
export function SignInAsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sign in as…</DialogTitle>
          <DialogDescription>
            See the product as another User, until you switch back.
          </DialogDescription>
        </DialogHeader>
        <Candidates />
      </DialogContent>
    </Dialog>
  );
}

/**
 * The listed Users, fetched afresh each time the dialog opens: the dialog
 * mounts its content only while it's open.
 */
function Candidates() {
  const [listing, setListing] = useState<Listing>({ state: "loading" });

  useEffect(() => {
    let current = true;
    fetch(impersonationPath, { headers: { Accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${response.status}`);
        const { users } = (await response.json()) as {
          users: ImpersonationCandidate[];
        };
        if (current) setListing({ state: "loaded", users });
      })
      .catch(() => {
        if (current) setListing({ state: "failed" });
      });
    return () => {
      current = false;
    };
  }, []);

  switch (listing.state) {
    case "loading":
      return (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Spinner />
          Loading Users…
        </div>
      );
    case "failed":
      return (
        <p className="text-sm text-destructive">
          Couldn't load the Users. Try again in a moment.
        </p>
      );
    case "loaded":
      return (
        <ul className="flex flex-col gap-1">
          {listing.users.map((candidate) => (
            <li key={candidate.email}>
              <Button
                type="submit"
                form={startForm}
                name="email"
                value={candidate.email}
                variant="ghost"
                disabled={!candidate.choosable}
                className="h-auto w-full cursor-pointer flex-col items-start gap-0 py-2 text-left"
              >
                {candidate.choosable ? (
                  <>
                    <span className="font-medium">{candidate.name}</span>
                    <span className="text-muted-foreground">
                      {candidate.email}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-medium">{candidate.email}</span>
                    <span className="text-muted-foreground">
                      {candidate.reason}
                    </span>
                  </>
                )}
              </Button>
            </li>
          ))}
        </ul>
      );
  }
}
