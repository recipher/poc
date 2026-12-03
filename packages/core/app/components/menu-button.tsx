import { Button } from "@poc/ui/components/button";
import { useSidebar } from "@poc/ui/components/sidebar";
import { MenuIcon } from "lucide-react";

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
      <MenuIcon />
    </Button>
  );
}
