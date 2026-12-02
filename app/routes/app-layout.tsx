import {
  BoxIcon,
  FolderTreeIcon,
  LogOutIcon,
  MapPinIcon,
  PackageIcon,
  PlusIcon,
  SettingsIcon,
  SwatchBookIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Form, NavLink, Outlet, useLocation } from "react-router";
import { LanguageSwitcher, ThemeSwitcher } from "~/components/preferences";
import { Badge } from "~/components/ui/badge";
import { Separator } from "~/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "~/components/ui/sidebar";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { requireUser, requireUserMiddleware } from "~/server/session";
import type { Route } from "./+types/app-layout";

export const middleware: Route.MiddlewareFunction[] = [requireUserMiddleware];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const summary = await inventory(getDb(), user.id).items.summary();
  return { user: { name: user.name, email: user.email }, lowStock: summary.lowStock };
}

type NavItem = { to: string; key: string; icon: typeof PackageIcon; end?: boolean };

const NAV_GROUPS: { label: "groupStock" | "groupStudio"; items: NavItem[] }[] = [
  {
    label: "groupStock",
    items: [
      { to: "/", key: "inventory", icon: PackageIcon, end: true },
      { to: "/items/new", key: "addItem", icon: PlusIcon },
      { to: "/low-stock", key: "lowStock", icon: TriangleAlertIcon },
      { to: "/categories", key: "categories", icon: FolderTreeIcon },
      { to: "/locations", key: "locations", icon: MapPinIcon },
    ],
  },
  { label: "groupStudio", items: [{ to: "/catalog", key: "catalog", icon: SwatchBookIcon }] },
];

const SETTINGS: NavItem = { to: "/settings", key: "settings", icon: SettingsIcon };

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <NavLink to="/">
                  <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                    <BoxIcon className="size-4" />
                  </div>
                  <span className="truncate font-medium">{t("app.name")}</span>
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          {NAV_GROUPS.map((group) => (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel>{t(`nav.${group.label}`)}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => (
                    <NavEntry key={item.to} item={item} pathname={pathname} lowStock={loaderData.lowStock} />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
          <SidebarGroup className="mt-auto">
            <SidebarGroupContent>
              <SidebarMenu>
                <NavEntry item={SETTINGS} pathname={pathname} lowStock={0} />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <div className="flex flex-col px-2 py-1 text-xs group-data-[collapsible=icon]:hidden">
                <span className="truncate font-medium">{loaderData.user.name}</span>
                <span className="truncate text-muted-foreground">{loaderData.user.email}</span>
              </div>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <Form method="post" action="/logout">
                <SidebarMenuButton type="submit" tooltip={t("nav.signOut")}>
                  <LogOutIcon />
                  <span>{t("nav.signOut")}</span>
                </SidebarMenuButton>
              </Form>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <div className="ml-auto flex items-center gap-1">
            {loaderData.lowStock > 0 && (
              <Badge variant="secondary" asChild>
                <NavLink to="/low-stock">
                  <TriangleAlertIcon data-icon="inline-start" />
                  {loaderData.lowStock}
                </NavLink>
              </Badge>
            )}
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </header>
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

function NavEntry({ item, pathname, lowStock }: { item: NavItem; pathname: string; lowStock: number }) {
  const { t } = useTranslation();
  const label = t(`nav.${item.key}` as "nav.inventory");
  // "/catalog" stays active on /catalog/new and /catalog/:id.
  const active = item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={label}>
        <NavLink to={item.to} end={item.end}>
          <item.icon />
          <span>{label}</span>
        </NavLink>
      </SidebarMenuButton>
      {item.key === "lowStock" && lowStock > 0 && <SidebarMenuBadge>{lowStock}</SidebarMenuBadge>}
    </SidebarMenuItem>
  );
}
