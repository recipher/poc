import { Button } from "@poc/ui/components/button";
import { useSidebar } from "@poc/ui/components/sidebar";
import { cn } from "@poc/ui/lib/utils";
import { Bars3Icon } from "@heroicons/react/20/solid";

/** Switches the sidebar between minimal and full (or opens the mobile drawer). */
export function MenuButton({ className }: { className?: string }) {
  const { isMobile, open, openMobile, toggleSidebar } = useSidebar();

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      // No fill on hover or while open: just the icon, with the nav links' pointer.
      className={cn(
        "cursor-pointer hover:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
        className,
      )}
      aria-label="Toggle navigation"
      aria-expanded={isMobile ? openMobile : open}
      onClick={toggleSidebar}
    >
      <Bars3Icon className="size-5" />
    </Button>
  );
}
