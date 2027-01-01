import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";

export function RealFilesWarning() {
  return (
    <p
      role="note"
      className="flex items-center gap-2 border-b border-warning-edge bg-warning-fill px-6 py-2 text-sm text-warning-text"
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
