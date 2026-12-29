import { themeScript } from "../theme-script";

/**
 * Place in `<head>` before `<Meta />` and `<Links />`. `<html>` needs
 * `suppressHydrationWarning`, since this script mutates it before hydration.
 */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: themeScript }} />;
}
