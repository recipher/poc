/**
 * Three radically different variants of the Home dashboard redesign, switchable
 * via `?variant=A|B|C` (plus `?persona=`, `?state=`, and `?account=`), mounted
 * on Home's `/` route (Sub-shape A) and runnable standalone via prototype-harness.
 *
 * Throwaway UI prototype — never merge to main.
 */

import * as React from "react";
import { useSearchParams } from "react-router";

import {
  PERSONAS,
  VARIANTS,
  VIEW_STATES,
  resolveHomeData,
  type PersonaId,
  type VariantMeta,
  type ViewStateId,
} from "./model";
import { PrototypeBar } from "./shared";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

function parseVariant(raw: string | null): VariantMeta["key"] {
  const upper = raw?.toUpperCase();
  return VARIANTS.some((v) => v.key === upper)
    ? (upper as VariantMeta["key"])
    : "A";
}

function parsePersona(raw: string | null): PersonaId {
  return PERSONAS.some((p) => p.id === raw) ? (raw as PersonaId) : "multi-hat";
}

function parseViewState(raw: string | null): ViewStateId {
  return VIEW_STATES.some((s) => s.id === raw)
    ? (raw as ViewStateId)
    : "normal";
}

export function HomePrototype() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [lastHref, setLastHref] = React.useState<string | null>(null);

  const variant = parseVariant(searchParams.get("variant"));
  const persona = parsePersona(searchParams.get("persona"));
  const viewState = parseViewState(searchParams.get("state"));
  const accountId = searchParams.get("account");

  const data = React.useMemo(
    () => resolveHomeData(persona, viewState, accountId),
    [persona, viewState, accountId],
  );

  const updateParam = React.useCallback(
    (key: string, value: string | null, resetAccount = false) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value === null) {
            next.delete(key);
          } else {
            next.set(key, value);
          }
          if (resetAccount) {
            next.delete("account");
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleVariantChange = React.useCallback(
    (next: VariantMeta["key"]) => updateParam("variant", next),
    [updateParam],
  );

  const handlePersonaChange = React.useCallback(
    (next: PersonaId) => updateParam("persona", next, true),
    [updateParam],
  );

  const handleViewStateChange = React.useCallback(
    (next: ViewStateId) => updateParam("state", next),
    [updateParam],
  );

  const handleSelectAccount = React.useCallback(
    (next: string | null) => updateParam("account", next),
    [updateParam],
  );

  return (
    <>
      {variant === "A" && (
        <VariantA
          data={data}
          onSelectAccount={handleSelectAccount}
          onNavigate={setLastHref}
        />
      )}
      {variant === "B" && (
        <VariantB
          data={data}
          onSelectAccount={handleSelectAccount}
          onNavigate={setLastHref}
        />
      )}
      {variant === "C" && (
        <VariantC
          data={data}
          onSelectAccount={handleSelectAccount}
          onNavigate={setLastHref}
        />
      )}

      <PrototypeBar
        variant={variant}
        persona={persona}
        viewState={viewState}
        lastHref={lastHref}
        onVariantChange={handleVariantChange}
        onPersonaChange={handlePersonaChange}
        onViewStateChange={handleViewStateChange}
      />
    </>
  );
}
