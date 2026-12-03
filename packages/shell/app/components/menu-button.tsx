import { Button } from "@poc/ui/components/button";
import { useSidebar } from "@poc/ui/components/sidebar";
import { Bars3Icon } from "@heroicons/react/20/solid";

/** Switches the sidebar between minimal and full (or opens the mobile drawer). */
export function MenuButton({ className }: { className?: string }) {
  const { isMobile, open, openMobile, toggleSidebar } = useSidebar();

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={className}
      aria-label="Toggle navigation"
      aria-expanded={isMobile ? openMobile : open}
      onClick={toggleSidebar}
    >
      <Bars3Icon />
    </Button>
  );
}
