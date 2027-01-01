import { ShellHeader } from "@poc/chrome/components/shell-header";
import { SidebarProvider } from "@poc/ui/components/sidebar";
import type { ComponentProps } from "react";
import { liveBell } from "../../src/bell.ts";
import { Opened } from "../../src/opened.tsx";

function nothing() {}

const aisha = { id: "aisha", name: "Aisha Khan", email: "aisha@example.com" };

function Header(props: Partial<ComponentProps<typeof ShellHeader>>) {
  return (
    <div className="-m-6">
      <SidebarProvider className="block">
        <ShellHeader
          user={{
            id: "kenji",
            name: "Kenji Tanaka",
            email: "kenji@example.com",
          }}
          bell={liveBell({ unread: 3 })}
          assistant={{ open: false, onToggle: nothing }}
          settings={{ href: "#settings" }}
          {...props}
        />
      </SidebarProvider>
    </div>
  );
}

const userMenu = "[aria-haspopup=menu]";
const userSheet = "[aria-label^=Account]";

export function Live() {
  return <Header />;
}

/** In Isolation there’s no Assistant and no Notifications. */
export function Isolated() {
  return <Header bell={undefined} assistant={undefined} settings={undefined} />;
}

export function AssistantOpen() {
  return <Header assistant={{ open: true, onToggle: nothing }} />;
}

export function AssistantReplying() {
  return (
    <Header assistant={{ open: false, replying: true, onToggle: nothing }} />
  );
}

export function UserMenuOpen() {
  return (
    <Opened button={userMenu}>
      <Header />
    </Opened>
  );
}

export function UserMenuWithNoSettings() {
  return (
    <Opened button={userMenu}>
      <Header settings={undefined} />
    </Opened>
  );
}

export function UserMenuOffersSigningInAs() {
  return (
    <Opened button={userMenu}>
      <Header impersonation={{ offered: true }} />
    </Opened>
  );
}

export function UserMenuWhileImpersonating() {
  return (
    <Opened button={userMenu}>
      <Header impersonation={{ offered: false, impersonator: aisha }} />
    </Opened>
  );
}

export function ClosedOnAPhone() {
  return <Header />;
}

export function UserSheetOnAPhone() {
  return (
    <Opened button={userSheet}>
      <Header impersonation={{ offered: true }} />
    </Opened>
  );
}

export function UserSheetWhileImpersonatingOnAPhone() {
  return (
    <Opened button={userSheet}>
      <Header impersonation={{ offered: false, impersonator: aisha }} />
    </Opened>
  );
}
