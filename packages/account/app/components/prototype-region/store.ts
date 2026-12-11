/**
 * PROTOTYPE, throw me away. The prototype's state, in the browser only:
 * which variant shows (`?variant=`, remembered in localStorage, as the
 * Account App's links keep only the list's search) and each Account's
 * region (sessionStorage; the server never sees it). An Account nobody has
 * edited gets a made-up region half the time, so both states show.
 */
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import type { Account } from "../../data/accounts.server";
import { regionsOf } from "./regions";

export const variants = ["A", "B", "C"] as const;
export type Variant = (typeof variants)[number];

export const variantNames: Record<Variant, string> = {
  A: "Cascading picks, separate detail",
  B: "One location search, one detail",
  C: "Optional free text, in the summary",
};

const variantKey = "prototype-region-variant";
const isVariant = (value: unknown): value is Variant =>
  variants.includes(value as Variant);

/** The variant showing, and a way to show another. */
export function usePrototypeVariant() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const fromUrl = new URLSearchParams(search).get("variant");

  const show = useCallback(
    (variant: Variant) => {
      localStorage.setItem(variantKey, variant);
      const params = new URLSearchParams(search);
      params.set("variant", variant);
      void navigate(
        { pathname, search: `?${params}`, hash },
        { replace: true, preventScrollReset: true },
      );
    },
    [navigate, pathname, search, hash],
  );

  // Put the remembered variant back in the URL after a link dropped it.
  useEffect(() => {
    const remembered = localStorage.getItem(variantKey);
    if (!isVariant(fromUrl) && isVariant(remembered) && remembered !== "A") {
      show(remembered);
    }
  }, [fromUrl, show]);

  return { variant: isVariant(fromUrl) ? fromUrl : "A", show } as const;
}

const regionKey = (id: string) => `prototype-region:${id}`;
const changed = "prototype-region-changed";

/** A made-up region for half the Accounts with a list, by their id. */
function madeUp(account: Pick<Account, "id" | "country">) {
  const list = regionsOf(account.country);
  if (!list) return "";
  const hash = [...account.id].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return hash % 2 === 0 ? list.names[hash % list.names.length] : "";
}

/** Keeps an Account's region for the prototype ("" for none). */
export function saveRegion(id: string, region: string) {
  sessionStorage.setItem(regionKey(id), region.trim());
  window.dispatchEvent(new Event(changed));
}

/**
 * The Account's region for the prototype, "" for none. Made up on the
 * server and until the browser reads what was saved.
 */
export function usePrototypeRegion(account: Pick<Account, "id" | "country">) {
  const [region, setRegion] = useState(() => madeUp(account));
  useEffect(() => {
    const read = () =>
      setRegion(
        sessionStorage.getItem(regionKey(account.id)) ?? madeUp(account),
      );
    read();
    window.addEventListener(changed, read);
    return () => window.removeEventListener(changed, read);
  }, [account.id, account.country]);
  return region;
}
