import {
  type ImpersonationCandidate,
  impersonationRoutes,
  type ImpersonationState,
} from "@poc/frame/impersonation";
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

export type { ImpersonationCandidate, ImpersonationState };

export const startForm = "impersonate";
export const switchBackForm = "switch-back";

/**
 * The forms the user menu's Impersonation controls submit, beside the
 * sign-out form in the Shell header, for the same reasons: the menu, sheet and
 * dialog are portaled, and `target="_top"` takes a Bridged Shell's out of
 * the Bridge's frame. Only the one that applies is there.
 */
export function ImpersonationForms({
  impersonation,
}: {
  impersonation: ImpersonationState | undefined;
}) {
  return (
    <>
      {impersonation?.offered && (
        <form
          id={startForm}
          method="post"
          action={impersonationRoutes.start}
          target="_top"
        />
      )}
      {impersonation?.impersonator && (
        <form
          id={switchBackForm}
          method="post"
          action={impersonationRoutes.switchBack}
          target="_top"
        >
          <input type="hidden" name="returnTo" />
        </form>
      )}
    </>
  );
}

/**
 * The address of the page in the top window, which switching back returns
 * it to: this window's own, unless the Shell header is framed (a Bridged Shell's
 * is its Bridge's Own URL).
 */
export type TopWindowUrl = () => string;

const thisWindowUrl: TopWindowUrl = () => window.location.href;

/**
 * Switching back's button's `onClick`: notes the page the top window is on
 * in the form, just before it submits. Read then, since the Shell follows
 * its App's Location behind React's back.
 */
export function rememberPage(topWindowUrl: TopWindowUrl = thisWindowUrl) {
  return (event: React.MouseEvent<HTMLButtonElement>) => {
    const returnTo = event.currentTarget.form?.elements.namedItem("returnTo");
    if (returnTo instanceof HTMLInputElement) {
      returnTo.value = topWindowUrl();
    }
  };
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
    // Aborted on cleanup, so StrictMode's second run in dev doesn't double
    // the lookups behind it.
    const controller = new AbortController();
    fetch(impersonationRoutes.list, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })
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
      controller.abort();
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
          Couldn’t load the Users. Try again in a moment.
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
