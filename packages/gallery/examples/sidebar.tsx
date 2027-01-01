import {
  CalendarIcon,
  EllipsisHorizontalIcon,
  PlusIcon,
  UsersIcon,
} from "@heroicons/react/16/solid";
import type { ComponentProps } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@poc/ui/components/sidebar";
import { TooltipProvider } from "@poc/ui/components/tooltip";
import { Opened } from "../src/opened.tsx";

function Page({
  defaultOpen,
  ...sidebar
}: ComponentProps<typeof Sidebar> & { defaultOpen?: boolean }) {
  return (
    <TooltipProvider>
      <div className="-m-6">
        <SidebarProvider defaultOpen={defaultOpen}>
          <Sidebar {...sidebar}>
            <SidebarHeader>
              <SidebarInput aria-label="Search" placeholder="Search" />
            </SidebarHeader>
            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupLabel>Records</SidebarGroupLabel>
                <SidebarGroupAction aria-label="Add a record">
                  <PlusIcon />
                </SidebarGroupAction>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton isActive tooltip="Workers">
                        <UsersIcon />
                        <span>Workers</span>
                      </SidebarMenuButton>
                      <SidebarMenuBadge>42</SidebarMenuBadge>
                      <SidebarMenuSub>
                        <SidebarMenuSubItem>
                          <SidebarMenuSubButton href="#active" isActive>
                            <span>Active</span>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                        <SidebarMenuSubItem>
                          <SidebarMenuSubButton href="#archived" size="sm">
                            <span>Archived</span>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      </SidebarMenuSub>
                    </SidebarMenuItem>
                    <SidebarMenuItem>
                      <SidebarMenuButton tooltip="Holidays">
                        <CalendarIcon />
                        <span>Holidays</span>
                      </SidebarMenuButton>
                      <SidebarMenuAction aria-label="More about Holidays">
                        <EllipsisHorizontalIcon />
                      </SidebarMenuAction>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
              <SidebarSeparator />
              <SidebarGroup>
                <SidebarGroupLabel>Loading</SidebarGroupLabel>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuSkeleton showIcon />
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuSkeleton />
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroup>
            </SidebarContent>
            <SidebarFooter>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton size="lg" variant="outline">
                    <UsersIcon />
                    <span>Large and outlined</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton size="sm" disabled>
                    <CalendarIcon />
                    <span>Small and disabled</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>
            <SidebarRail />
          </Sidebar>
          <SidebarInset>
            <div className="p-4">
              <SidebarTrigger />
              <p>The page beside it.</p>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </div>
    </TooltipProvider>
  );
}

export function Open() {
  return <Page />;
}

export function CollapsedToIcons() {
  return <Page defaultOpen={false} collapsible="icon" />;
}

export function Hidden() {
  return <Page defaultOpen={false} />;
}

export function OnTheRight() {
  return <Page side="right" />;
}

export function Floating() {
  return <Page variant="floating" />;
}

export function Inset() {
  return <Page variant="inset" />;
}

export function NotCollapsible() {
  return <Page collapsible="none" />;
}

export function ClosedOnAPhone() {
  return <Page />;
}

export function OpenOnAPhone() {
  return (
    <Opened button="[data-sidebar=trigger]">
      <Page />
    </Opened>
  );
}
