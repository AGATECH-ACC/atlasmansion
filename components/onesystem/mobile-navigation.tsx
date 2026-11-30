"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RiArrowLeftSLine, RiArrowRightSLine, RiBankCardLine, RiBookOpenLine, RiDashboardLine, RiFileList3Line, RiGridLine, RiGroupLine, RiMegaphoneLine, RiSettings3Line, RiShoppingBasket2Line, RiStore2Line } from "@remixicon/react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

type NavigationModule = {
  href: string;
  label: string;
  active: boolean;
  children: Array<{ href: string; label: string; active: boolean }>;
};

const moreIcons = {
  "/operations": RiShoppingBasket2Line,
  "/marketing": RiMegaphoneLine,
  "/hr": RiGroupLine,
  "/documents": RiFileList3Line,
  "/wiki": RiBookOpenLine,
  "/settings": RiSettings3Line
};

const groupDetails: Record<string, { description: string; sections: Array<{ href: string; label: string; description: string }> }> = {
  "/operations": {
    description: "Plan production and track transfers, receiving and wastage.",
    sections: [
      { href: "/operations", label: "Production overview", description: "See planned, produced, transferred and wasted quantities." },
      { href: "/operations#production-board", label: "Daily production board", description: "Find production records and add or edit batches, transfers and receiving counts." }
    ]
  },
  "/marketing": {
    description: "Manage campaigns, budgets and approval status.",
    sections: [
      { href: "/marketing", label: "Marketing overview", description: "Review campaign activity and budget totals." },
      { href: "/marketing#campaigns", label: "Campaigns", description: "Find, create and manage campaigns, including their approval and completion status." }
    ]
  },
  "/hr": {
    description: "Manage staff records, roles, outlet access and shifts.",
    sections: [
      { href: "/hr", label: "Team overview", description: "Review staffing and access across the workspace." },
      { href: "/hr#staff-access", label: "Staff access", description: "Find staff records and manage roles, outlet assignments and active status." }
    ]
  },
  "/documents": {
    description: "Keep business files organised and linked to their records.",
    sections: [
      { href: "/documents", label: "Document overview", description: "Review stored files, linked records and documents needing review." },
      { href: "/documents#document-register", label: "Document register", description: "Search, upload and manage documents and their related business records." }
    ]
  },
  "/wiki": {
    description: "Browse the team's SOPs, definitions and workflow rules.",
    sections: [
      { href: "/wiki", label: "Knowledge overview", description: "Review published knowledge, drafts and records needing review." },
      { href: "/wiki#wiki-records", label: "Wiki records", description: "Find and manage SOPs, business definitions, workflow rules and table maps." }
    ]
  },
  "/settings": {
    description: "Configure business details and the records used across your workspace.",
    sections: [
      { href: "/settings#business-profile", label: "Business profile & approvals", description: "Business name, currency, timezone, expense threshold and owner approval rules." },
      { href: "/settings#modules", label: "Module toggles", description: "Review and configure the modules saved in your business settings." },
      { href: "/settings#outlets", label: "Outlets", description: "Add or update outlets used by sales, imports, stock and operations." },
      { href: "/settings#product-categories", label: "Product categories", description: "Manage categories used by products, production and reporting." }
    ]
  }
};

export function MobileNavigation({ modules }: { modules: NavigationModule[] }) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const groupTitle = useRef<HTMLHeadingElement>(null);
  const groupButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const isMobile = useIsMobile();
  useEffect(() => {
    if (!isMobile) setOpenMenu(null);
  }, [isMobile]);
  useEffect(() => {
    if (selectedGroup) groupTitle.current?.focus();
  }, [selectedGroup]);
  const home = modules.find((module) => module.href === "/");
  const sales = modules.find((module) => module.href === "/sales");
  const finance = modules.find((module) => module.href === "/finance");
  const otherModules = modules.filter((module) => !["/", "/sales", "/finance"].includes(module.href));
  const menus = [
    { key: "sales", label: "Sales", icon: RiStore2Line, modules: sales ? [sales] : [] },
    { key: "finance", label: "Finance", icon: RiBankCardLine, modules: finance ? [finance] : [] },
    { key: "more", label: "More", icon: RiGridLine, modules: otherModules }
  ].filter((menu) => menu.modules.length > 0);
  const tabClass = "flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
  const iconClass = "flex h-7 w-12 items-center justify-center rounded-full";

  return (
    <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t bg-background/95 pt-1 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.25rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] shadow-[0_-4px_20px_rgb(0_0_0/0.04)] backdrop-blur-md md:hidden">
      {home ? (
        <Link href="/company-dashboard" aria-current={home.active ? "page" : undefined} className={cn(tabClass, home.active && "text-primary")}>
          <span className={cn(iconClass, home.active && "bg-primary/10")}><RiDashboardLine aria-hidden="true" className="size-5" /></span>
          <span>Home</span>
        </Link>
      ) : null}
      {menus.map((menu) => {
        const active = menu.modules.some((module) => module.active);
        const Icon = menu.icon;
        const selectedModule = menu.key === "more" ? menu.modules.find((module) => module.href === selectedGroup) : undefined;
        const details = selectedModule ? groupDetails[selectedModule.href] : undefined;
        const sections = details?.sections ?? selectedModule?.children.map((child) => ({ ...child, description: `Open ${child.label.toLowerCase()}.` })) ?? [];
        return (
          <Sheet key={menu.key} open={isMobile && openMenu === menu.key} onOpenChange={(open) => { setOpenMenu(open ? menu.key : null); setSelectedGroup(null); }}>
            <SheetTrigger asChild>
              <button type="button" aria-current={active ? "true" : undefined} className={cn(tabClass, active && "text-primary")}>
                <span className={cn(iconClass, active && "bg-primary/10")}><Icon aria-hidden="true" className="size-5" /></span>
                <span>{menu.label}</span>
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" className="max-h-[80dvh] gap-0 rounded-t-3xl pb-[max(1rem,env(safe-area-inset-bottom))] [&>button]:size-11 [&>button]:top-3 [&>button]:right-3">
              <SheetHeader className="shrink-0 px-5 pt-5 pb-3 pr-16">
                {selectedModule ? (
                  <button type="button" className="-ml-2 mb-1 flex min-h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={() => { const previous = selectedGroup; setSelectedGroup(null); requestAnimationFrame(() => { if (previous) groupButtons.current[previous]?.focus(); }); }}>
                    <RiArrowLeftSLine aria-hidden="true" className="size-5" />Back to all groups
                  </button>
                ) : null}
                <SheetTitle ref={menu.key === "more" ? groupTitle : undefined} tabIndex={-1} className="text-xl font-semibold outline-none">{selectedModule?.label ?? (menu.label === "More" ? "More modules" : menu.label)}</SheetTitle>
                <SheetDescription>{selectedModule ? details?.description ?? "Choose a section to continue." : menu.key === "more" ? "Choose a group to see its sections and details." : "Choose a workspace to continue."}</SheetDescription>
              </SheetHeader>
              <div className="min-h-0 overflow-y-auto overscroll-contain px-3">
                {selectedModule ? (
                  <div className="grid gap-2 px-1 pt-1 pb-2">
                    {sections.map((section) => (
                      <Link key={section.href} href={section.href} onClick={() => { setOpenMenu(null); setSelectedGroup(null); }}
                        className="flex min-h-20 items-center gap-3 rounded-2xl border border-border/60 bg-muted/30 px-4 py-3 hover:border-primary/30 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <span className="grid min-w-0 flex-1 gap-1">
                          <span className="text-sm font-semibold">{section.label}</span>
                          <span className="text-xs leading-5 text-muted-foreground">{section.description}</span>
                        </span>
                        <RiArrowRightSLine aria-hidden="true" className="size-5 shrink-0 text-primary" />
                      </Link>
                    ))}
                  </div>
                ) : menu.key === "more" ? (
                  <div className="grid grid-cols-2 gap-2 px-1 pt-1 pb-2 min-[360px]:grid-cols-3">
                    {menu.modules.map((module) => {
                      const ModuleIcon = moreIcons[module.href as keyof typeof moreIcons] ?? RiGridLine;
                      return (
                        <button key={module.href} type="button" ref={(node) => { groupButtons.current[module.href] = node; }} aria-label={`${module.label} details`} aria-current={module.active ? "true" : undefined}
                          onClick={() => setSelectedGroup(module.href)}
                          className={cn("flex min-h-32 min-w-0 flex-col items-center gap-2 rounded-2xl border border-border/60 bg-muted/30 px-2 py-4 text-center transition-colors hover:border-primary/30 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", module.active && "border-primary/40 bg-primary/10 text-primary")}>
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                            <ModuleIcon aria-hidden="true" className="size-6" />
                          </span>
                          <span className="text-sm font-semibold">{module.label}</span>
                          <span className="text-xs leading-4 text-muted-foreground">{groupDetails[module.href]?.sections.length ?? module.children.length} sections</span>
                        </button>
                      );
                    })}
                  </div>
                ) : menu.modules.map((module) => (
                  <section key={module.href} aria-label={module.label} className="mb-2">
                    {module.children.map((child) => (
                      <Link key={child.href} href={child.href} aria-current={child.active ? "page" : undefined}
                        onClick={() => setOpenMenu(null)}
                        className={cn("flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary hover:bg-muted", child.active && "bg-primary/10 font-semibold text-primary")}>
                        <span>{child.label}</span><RiArrowRightSLine aria-hidden="true" className="size-5 shrink-0" />
                      </Link>
                    ))}
                  </section>
                ))}
              </div>
            </SheetContent>
          </Sheet>
        );
      })}
    </nav>
  );
}
