import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";

/**
 * On every stage but production, above every page: never send real files.
 * It stays, as anyone may arrive at any page.
 */
export function RealFilesWarning() {
  return (
    <p
      role="note"
      className="flex items-center gap-2 border-b border-amber-500/40 bg-amber-500/10 px-6 py-2 text-sm"
    >
      <ExclamationTriangleIcon aria-hidden className="size-4 shrink-0" />
      <span>
        <strong className="font-medium">
          This is a test system. Never send real files.
        </strong>{" "}
        Use made-up ones only.
      </span>
    </p>
  );
}
