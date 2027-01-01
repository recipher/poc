import { CouldntLoad } from "@poc/ui/patterns/empty-state";
import { useRevalidator } from "react-router";

/**
 * What Home couldn't load, and a retry, which loads the whole page again.
 * `waiting` is for an answer that comes after the page, still on its way.
 */
export function Unavailable({
  what,
  part = true,
  waiting = false,
}: {
  what: string;
  part?: boolean;
  waiting?: boolean;
}) {
  const revalidator = useRevalidator();
  return (
    <CouldntLoad
      noun={{ many: what }}
      part={part}
      retrying={waiting || revalidator.state === "loading"}
      onRetry={() => void revalidator.revalidate()}
    />
  );
}
