"use client"

import * as React from "react"
import { RiMore2Line } from "@remixicon/react"
import { useIsMobile } from "@/hooks/use-mobile"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type ActionProps = {
  children?: React.ReactNode
  className?: string
  disabled?: boolean
  title?: string
  "aria-label"?: string
}

function flatten(node: React.ReactNode): React.ReactNode[] {
  return React.Children.toArray(node).flatMap(child =>
    React.isValidElement<ActionProps>(child) && child.type === React.Fragment
      ? flatten(child.props.children) : [child])
}

function hasText(node: React.ReactNode): boolean {
  return React.Children.toArray(node).some(child =>
    typeof child === "string" ? !!child.trim() : typeof child === "number" ||
      (React.isValidElement<ActionProps>(child) && hasText(child.props.children)))
}

// Keep the original buttons and links, including their handlers, disabled states
// and confirmation flows. Only their placement changes on phones.
export function RecordActions({ children, className, label = "More actions" }: {
  children: React.ReactNode
  className?: string
  label?: string
}) {
  const mobile = useIsMobile()
  if (!mobile) return <div className={cn("flex justify-end gap-2", className)}>{children}</div>
  const actions = flatten(children).filter(React.isValidElement<ActionProps>)
  const labelled = (action: React.ReactElement<ActionProps>) => React.cloneElement(action, {
    className: cn(action.props.className, "min-h-11 w-auto min-w-11 px-3"),
    children: hasText(action.props.children) ? action.props.children : <>{action.props.children}<span>{action.props.title || action.props["aria-label"] || (action.props.className?.includes("text-destructive") ? "Delete" : "Open")}</span></>,
  })
  const [primary, ...secondary] = actions
  return <div className="record-actions flex items-center justify-end gap-2">
    {primary ? labelled(primary) : null}
    {secondary.length ? <DropdownMenu>
      <DropdownMenuTrigger asChild><Button aria-label={label} variant="outline" size="icon" className="size-11 shrink-0"><RiMore2Line className="size-5" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-2rem)] bg-popover">
        {secondary.map((action, index) => <DropdownMenuItem key={action.key ?? index} asChild disabled={action.props.disabled}>
          {React.cloneElement(labelled(action), { className: cn(action.props.className, "min-h-11 h-auto w-full justify-start rounded-lg border-0 bg-transparent px-3 py-2 text-left whitespace-normal shadow-none") })}
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu> : null}
  </div>
}

export function RecordDetails({ label, children }: { label: string; children: React.ReactNode }) {
  const mobile = useIsMobile()
  if (!mobile) return <>{children}</>
  return <details className="min-w-0 text-xs text-muted-foreground">
    <summary className="flex min-h-11 cursor-pointer items-center gap-1 font-medium">{label}<span aria-hidden="true">⌄</span></summary>
    <div className="break-words pb-2">{children}</div>
  </details>
}
