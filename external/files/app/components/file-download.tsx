import { ArrowDownTrayIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";

import { downloadMessages } from "../lib/downloads";
import type { TransferSide } from "../lib/transfers";
import { useDownload } from "../lib/use-download";

/**
 * Downloads one file as `side`, and says beneath how it went. Only
 * `offered` while the User may: what the last try said stays, even once
 * they may not.
 */
export function FileDownload({
  file,
  side,
  offered,
}: {
  file: { id: string; name: string };
  side: TransferSide;
  offered: boolean;
}) {
  const { download, asking, outcome } = useDownload(file.id, side);
  return (
    <>
      {offered && (
        <Button
          size="sm"
          variant="outline"
          disabled={asking}
          aria-label={`Download ${file.name}`}
          onClick={() => void download()}
        >
          <ArrowDownTrayIcon aria-hidden className="size-4" />
          Download
        </Button>
      )}
      <p
        role="status"
        className={
          !outcome
            ? "sr-only"
            : `basis-full ${outcome === "started" ? "text-muted-foreground" : "text-destructive"}`
        }
      >
        {outcome && downloadMessages[outcome]}
      </p>
    </>
  );
}
