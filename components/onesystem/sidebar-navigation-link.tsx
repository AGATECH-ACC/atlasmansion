"use client";
import Link from "next/link";
import type { ComponentProps } from "react";
import { useSidebar } from "@/components/ui/sidebar";

export function SidebarNavigationLink(props: ComponentProps<typeof Link>) {
  const { setOpenMobile } = useSidebar();
  return <Link {...props} onClick={event => {
    props.onClick?.(event);
    if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) setOpenMobile(false);
  }} />;
}
