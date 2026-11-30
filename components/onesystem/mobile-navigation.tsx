"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RiArrowRightSLine, RiBankCardLine, RiBookOpenLine, RiDashboardLine, RiFileList3Line, RiGridLine, RiGroupLine, RiMegaphoneLine, RiSettings3Line, RiShoppingBasket2Line, RiStore2Line } from "@remixicon/react";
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

export function MobileNavigation({ modules }: { modules: NavigationModule[] }) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const isMobile = useIsMobile();
  useEffect(() => {
    if (!isMobile) setOpenMenu(null);
  }, [isMobile]);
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
        return (
          <Sheet key={menu.key} open={isMobile && openMenu === menu.key} onOpenChange={(open) => setOpenMenu(open ? menu.key : null)}>
            <SheetTrigger asChild>
              <button type="button" aria-current={active ? "true" : undefined} className={cn(tabClass, active && "text-primary")}>
                <span className={cn(iconClass, active && "bg-primary/10")}><Icon aria-hidden="true" className="size-5" /></span>
                <span>{menu.label}</span>
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" className="max-h-[80dvh] gap-0 rounded-t-3xl pb-[max(1rem,env(safe-area-inset-bottom))] [&>button]:size-11 [&>button]:top-3 [&>button]:right-3">
              <SheetHeader className="shrink-0 px-5 pt-5 pb-3 pr-16">
                <SheetTitle className="text-xl font-semibold">{menu.label === "More" ? "More modules" : menu.label}</SheetTitle>
                <SheetDescription>Choose a workspace to continue.</SheetDescription>
              </SheetHeader>
              <div className="min-h-0 overflow-y-auto overscroll-contain px-3">
                {menu.key === "more" ? (
                  <div className="grid grid-cols-2 gap-2 px-1 pt-1 pb-2 min-[360px]:grid-cols-3">
                    {menu.modules.flatMap((module) => {
                      const ModuleIcon = moreIcons[module.href as keyof typeof moreIcons] ?? RiGridLine;
                      return module.children.map((child) => (
                        <Link key={child.href} href={child.href} aria-current={child.active ? "page" : undefined}
                          onClick={() => setOpenMenu(null)}
                          className={cn("flex min-h-32 min-w-0 flex-col items-center gap-2 rounded-2xl border border-border/60 bg-muted/30 px-2 py-4 text-center transition-colors hover:border-primary/30 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", child.active && "border-primary/40 bg-primary/10 text-primary")}>
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                            <ModuleIcon aria-hidden="true" className="size-6" />
                          </span>
                          <span className="text-sm font-semibold">{module.label}</span>
                          <span className="text-xs leading-4 text-muted-foreground">{child.label}</span>
                        </Link>
                      ));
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
