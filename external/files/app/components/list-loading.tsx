import { WhileLoading } from "@poc/ui/patterns/while-loading";
import type { ReactNode } from "react";
import { useLocation, useNavigation } from "react-router";

/**
 * Around a list's rows and pager, dimmed while others load in their place: when
 * any of `params`, which choose its rows, changes in the page's address. Opening a
 * record dims nothing, and nor does reading the page again after a Nudge.
 */
export function ListLoading({
  label,
  params,
  searching = false,
  result,
  children,
}: {
  label: string;
  params: readonly string[];
  /** Others are on their way without the address changing. */
  searching?: boolean;
  /** What a screen reader hears at the end, in place of "… loaded". */
  result?: string;
  children: ReactNode;
}) {
  const navigation = useNavigation();
  const shown = useLocation();
  const paged =
    navigation.state === "loading" &&
    navigation.location.pathname === shown.pathname &&
    params.some(
      (param) =>
        new URLSearchParams(navigation.location.search).get(param) !==
        new URLSearchParams(shown.search).get(param),
    );
  return (
    <WhileLoading
      loading={paged || searching}
      label={label}
      result={result === undefined ? undefined : () => result}
      className="flex flex-col gap-3"
    >
      {children}
    </WhileLoading>
  );
}
