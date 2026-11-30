import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  RiArrowRightSLine,
  RiBankCardLine,
  RiBookOpenLine,
  RiBuilding2Line,
  RiDashboardLine,
  RiFileList3Line,
  RiFolder3Line,
  RiGroupLine,
  RiMegaphoneLine,
  RiSettings3Line,
  RiShoppingBasket2Line,
  RiStore2Line
} from "@remixicon/react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from "@/components/ui/breadcrumb";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import packageInfo from "@/package.json";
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
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger
} from "@/components/ui/sidebar";
import { SidebarNavigationLink } from "@/components/onesystem/sidebar-navigation-link";
import { MobileNavigation } from "@/components/onesystem/mobile-navigation";
import { AuthSessionControl } from "@/components/onesystem/auth-session-control";
import { LiveSupabaseAuthGate } from "@/components/onesystem/live-supabase-auth-gate";
import { activeClient, navItems } from "@/data/onesystem";
import { DeleteConfirmationHost } from "@/lib/onesystem/delete-confirmation";

const moduleChildren: Record<string, Array<{ href: string; label: string }>> = {
  "/": [{ href: "/company-dashboard", label: "Company Dashboard" }],
  "/sales": [
    { href: "/sales", label: "Daily Sales" },
    { href: "/crm", label: "Customer Directory" },
    { href: "/product", label: "Menu & Products" },
    { href: "/catering", label: "Catering Orders" }
  ],
  "/operations": [{ href: "/operations", label: "Production board" }],
  "/finance": [
    { href: "/finance", label: "Finance dashboard" },
    { href: "/finance/pnl", label: "Profit & Loss" },
    { href: "/finance/expenses", label: "Expenses" },
    { href: "/finance/invoices", label: "Invoices" },
    { href: "/supplier", label: "Supplier Management" },
    { href: "/finance/month-close", label: "Month close" }
  ],
  "/marketing": [{ href: "/marketing", label: "Campaigns" }],
  "/hr": [{ href: "/hr", label: "Team access" }],
  "/wiki": [{ href: "/wiki", label: "Business wiki" }],
  "/documents": [{ href: "/documents", label: "Document register" }],
  "/settings": [{ href: "/settings", label: "Client profile" }]
};

const navGroups = [
  { key: "department", label: "Departments" },
  { key: "system", label: "System" }
] as const;

const sidebarLinkClass =
  "flex h-9 w-full cursor-pointer list-none items-center gap-2 overflow-hidden rounded-lg px-3 py-2 text-left text-sm outline-hidden transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring [&::-webkit-details-marker]:hidden [&_svg]:size-4 [&_svg]:shrink-0 [&>span:nth-child(2)]:truncate";

const sidebarSubLinkClass =
  "flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sm text-sidebar-foreground outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>span:last-child]:truncate";

const sidebarActiveClass = "bg-sidebar-accent font-medium text-sidebar-accent-foreground";

const moduleIcons = {
  "/": RiDashboardLine,
  "/sales": RiStore2Line,
  "/operations": RiShoppingBasket2Line,
  "/finance": RiBankCardLine,
  "/marketing": RiMegaphoneLine,
  "/hr": RiGroupLine,
  "/documents": RiFileList3Line,
  "/wiki": RiBookOpenLine,
  "/settings": RiSettings3Line
};

function isActiveNavItem(itemHref: string, activeHref: string) {
  const children = moduleChildren[itemHref] ?? [];

  if (children.some((child) => isActiveChildItem(child.href, activeHref))) {
    return true;
  }

  if (itemHref === "/") {
    return activeHref === "/";
  }

  return activeHref === itemHref || activeHref.startsWith(`${itemHref}/`);
}

function isActiveChildItem(itemHref: string, activeHref: string) {
  if (itemHref === "/") {
    return activeHref === "/";
  }

  if (itemHref === "/catering" || itemHref === "/crm" || itemHref === "/product") {
    return activeHref === itemHref || activeHref.startsWith(`${itemHref}/`);
  }

  return activeHref === itemHref;
}

function getCurrentSection(activeHref: string) {
  const activeModule = navItems.find((item) => isActiveNavItem(item.href, activeHref));

  if (activeModule) {
    const child = moduleChildren[activeModule.href]?.find((childItem) => isActiveChildItem(childItem.href, activeHref));

    if (child) {
      return child.label;
    }

    return activeModule.label;
  }

  return "Workspace";
}

function AtlasSidebar({ activeHref, eyebrow }: { activeHref: string; eyebrow: string }) {
  return (
    <Sidebar collapsible="offcanvas" variant="inset" hideOnMobile>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarNavigationLink
              className="flex min-h-14 w-full items-center gap-2 rounded-lg px-3 py-2 text-sm outline-hidden transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
              href="/company-dashboard"
            >
              <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-sm ring-1 ring-primary/15">
                <Image
                  alt=""
                  className="size-full object-cover"
                  height={40}
                  priority
                  src="/brand/atlas-maison-mark.png"
                  width={40}
                />
              </span>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate font-semibold">{activeClient.businessName}</span>
                <span className="truncate text-xs text-muted-foreground">{eyebrow}</span>
              </span>
            </SidebarNavigationLink>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {navGroups.map((group) => {
          const items = navItems.filter((item) => (item.group ?? "department") === group.key);

          if (!items.length) {
            return null;
          }

          return (
            <SidebarGroup key={group.key}>
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((item) => {
                    const Icon = moduleIcons[item.href as keyof typeof moduleIcons] ?? RiFolder3Line;
                    const active = isActiveNavItem(item.href, activeHref);
                    const children = moduleChildren[item.href] ?? [{ href: item.href, label: item.label }];

                    return (
                      <SidebarMenuItem key={item.href}>
                        <details className="group/module" open={active}>
                          <summary className={`${sidebarLinkClass} ${active ? sidebarActiveClass : ""}`}>
                            <Icon />
                            <span>{item.label}</span>
                            <RiArrowRightSLine className="ml-auto transition-transform group-open/module:rotate-90" />
                          </summary>
                          <SidebarMenuSub>
                            {children.map((child) => {
                              const childActive = active && isActiveChildItem(child.href, activeHref);

                              return (
                                <SidebarMenuSubItem key={`${item.href}-${child.href}-${child.label}`}>
                                  <SidebarNavigationLink
                                    className={`${sidebarSubLinkClass} ${childActive ? sidebarActiveClass : ""}`}
                                    href={child.href}
                                  >
                                    <span>{child.label}</span>
                                  </SidebarNavigationLink>
                                </SidebarMenuSubItem>
                              );
                            })}
                          </SidebarMenuSub>
                        </details>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <div className="rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-3 text-xs text-sidebar-foreground/75">
          <div className="mb-2 flex items-center gap-2 font-medium text-sidebar-foreground">
            <RiBuilding2Line />
            <span>{activeClient.platformName} support</span>
          </div>
          <p>{activeClient.copy.sidebarDescription}</p>
          <div className="mt-3 flex items-center justify-between border-t border-sidebar-border pt-2 text-[11px]">
            <span>Version control</span>
            <span className="font-mono font-medium text-sidebar-foreground">v{packageInfo.version}</span>
          </div>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

export function OneSystemShell({
  title,
  description,
  children,
  eyebrow = activeClient.platformName,
  activeHref = "/"
}: {
  title: string;
  description: string;
  children: ReactNode;
  eyebrow?: string;
  activeHref?: string;
}) {
  const section = getCurrentSection(activeHref);

  return (
    <SidebarProvider
      className="onesystem-workspace"
      style={
        {
          "--sidebar-width": "18rem",
          "--header-height": "3.5rem"
        } as CSSProperties
      }
    >
      <DeleteConfirmationHost />
      <AtlasSidebar activeHref={activeHref} eyebrow={eyebrow} />
      <SidebarInset className="relative min-h-svh min-w-0 overflow-x-clip bg-[#f8f3f2] pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        <div aria-hidden="true" className="admin-brand-watermark">
          <Image
            alt=""
            className="object-contain"
            fill
            priority
            sizes="(max-width: 767px) 672px, min(72vw, 896px)"
            src="/brand/atlas-maison-mark.png"
          />
        </div>
        <header className="sticky top-0 z-30 flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background/88 px-4 backdrop-blur-md sm:px-6">
          <SidebarTrigger className="-ml-1 hidden size-11 shrink-0 md:inline-flex" />
          <Separator className="mr-2 hidden data-vertical:h-4 md:block" orientation="vertical" />
          <Breadcrumb className="min-w-0 flex-1">
            <BreadcrumbList className="flex-nowrap gap-1 overflow-hidden sm:gap-2">
              <BreadcrumbItem>
                <span className="hidden sm:inline">{activeClient.businessName}</span>
                <span className="sm:hidden">{activeClient.brandShortName}</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage className="truncate text-xs sm:text-sm">{section}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="ml-auto shrink-0"><AuthSessionControl /></div>
        </header>
        <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 p-3 sm:gap-6 sm:p-6 [&>*]:shrink-0">
          <Card className="rounded-[1.75rem] bg-card/95 shadow-sm backdrop-blur-sm">
            <CardHeader>
              <div>
                <Badge className="mb-2 w-fit sm:mb-4">{eyebrow}</Badge>
                <CardTitle className="text-2xl font-semibold tracking-tight sm:text-5xl">{title}</CardTitle>
                <CardDescription className="mt-2 max-w-3xl text-sm sm:mt-3 sm:text-base">{description}</CardDescription>
              </div>
            </CardHeader>
          </Card>
          <LiveSupabaseAuthGate>{children}</LiveSupabaseAuthGate>
        </div>
      </SidebarInset>
      <MobileNavigation modules={navItems.map((item) => ({
        href: item.href,
        label: item.label,
        active: isActiveNavItem(item.href, activeHref),
        children: (moduleChildren[item.href] ?? [{ href: item.href, label: item.label }]).map((child) => ({
          ...child,
          active: isActiveChildItem(child.href, activeHref)
        }))
      }))} />
    </SidebarProvider>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  tone = "default"
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "default" | "good" | "warn" | "danger";
}) {
  const toneClass = {
    default: "",
    good: "text-emerald-600",
    warn: "text-amber-700",
    danger: "text-destructive"
  }[tone];

  return (
    <Card className="rounded-[1.75rem]">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className={`text-3xl font-semibold ${toneClass}`}>{value}</CardTitle>
        <CardDescription>{detail}</CardDescription>
      </CardHeader>
    </Card>
  );
}

export function StatusList({
  title,
  description,
  items
}: {
  title: string;
  description: string;
  items: Array<{ label: string; value: string; detail?: string }>;
}) {
  return (
    <Card className="rounded-[1.75rem]">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {items.map((item) => (
          <div className="rounded-2xl bg-muted/50 p-4" key={item.label}>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium">{item.label}</span>
              <span className="font-semibold">{item.value}</span>
            </div>
            {item.detail ? <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p> : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
