"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

const ColumnLabels = React.createContext<string[]>([])
const TableSection = React.createContext<"head" | "body" | "foot">("body")
type MobileCellKind = "title" | "amount" | "status" | "actions" | "detail"

function mobileCellKind(label: string, column: number): MobileCellKind {
  if (column === 0) return "title"
  if (/^(Actions?|Batch \/ Action)$/.test(label)) return "actions"
  if (/^(Total|Amount|Price|Outstanding|Expected|Nett|On Hand)$/.test(label)) return "amount"
  if (/^(Status|Active)$/.test(label)) return "status"
  return "detail"
}

function nodeText(node: React.ReactNode): string {
  return React.Children.toArray(node).map(child => typeof child === "string" || typeof child === "number"
    ? String(child) : React.isValidElement<{ children?: React.ReactNode }>(child) ? nodeText(child.props.children) : "").join("").trim()
}
function columnLabels(node: React.ReactNode): string[] {
  return React.Children.toArray(node).flatMap(child => {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return []
    return child.type === TableHead ? [nodeText(child.props.children)] : columnLabels(child.props.children)
  })
}

function Table({ className, children, mobileBreakpoint = "md", ...props }: React.ComponentProps<"table"> & { mobileBreakpoint?: "md" | "xl" }) {
  return <ColumnLabels.Provider value={columnLabels(children)}>
    <div data-slot="table-container" data-mobile-breakpoint={mobileBreakpoint} className="relative w-full min-w-0 overflow-x-auto">
      <table data-slot="table" className={cn("w-full caption-bottom text-sm", className)} {...props}>{children}</table>
    </div>
  </ColumnLabels.Provider>
}
function TableHeader({ className, children, ...props }: React.ComponentProps<"thead">) {
  return <thead data-slot="table-header" className={cn("[&_tr]:border-b", className)} {...props}>
    <TableSection.Provider value="head">{children}</TableSection.Provider>
  </thead>
}
function TableBody({ className, children, ...props }: React.ComponentProps<"tbody">) {
  const labels = React.useContext(ColumnLabels)
  const rows = React.Children.toArray(children)
  return <tbody data-slot="table-body" className={cn("[&_tr:last-child]:border-0", className)} {...props}>
    <TableSection.Provider value="body">{rows.length ? children : <TableRow><TableCell colSpan={Math.max(labels.length, 1)} className="text-muted-foreground">No records to show.</TableCell></TableRow>}</TableSection.Provider>
  </tbody>
}
function TableFooter({ className, children, ...props }: React.ComponentProps<"tfoot">) {
  return <tfoot data-slot="table-footer" className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", className)} {...props}>
    <TableSection.Provider value="foot">{children}</TableSection.Provider>
  </tfoot>
}
function TableRow({ className, children, ...props }: React.ComponentProps<"tr">) {
  const labels = React.useContext(ColumnLabels)
  const section = React.useContext(TableSection)
  let column = 0
  const cells = React.Children.map(children, child => {
    if (!React.isValidElement<{ colSpan?: number; mobileLabel?: string; mobileKind?: MobileCellKind }>(child) || child.type !== TableCell) return child
    const label = (child.props.colSpan ?? 1) > 1 ? "" : labels[column] || ""
    const mobileKind = child.props.mobileKind ?? ((child.props.colSpan ?? 1) > 1 ? "detail" : mobileCellKind(label, column))
    column += child.props.colSpan ?? 1
    return React.cloneElement(child, { mobileLabel: label, mobileKind })
  })
  return <tr data-slot="table-row" data-mobile-record={section === "body" ? "true" : undefined}
    className={cn("border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted", className)} {...props}>{cells}</tr>
}
function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return <th data-slot="table-head" scope="col" className={cn("h-12 px-3 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0", className)} {...props} />
}
function TableCell({ className, children, mobileLabel = "", mobileKind = "detail", ...props }: React.ComponentProps<"td"> & { mobileLabel?: string; mobileKind?: MobileCellKind }) {
  const status = mobileKind === "status" ? nodeText(children).toLowerCase() : ""
  const tone = /^(active|approved|paid|published|completed|yes)$/.test(status) ? "positive"
    : /^(pending|pending approval|low stock|draft)$/.test(status) ? "pending"
    : /^(overdue|rejected|out of stock)$/.test(status) ? "negative" : undefined
  return <td data-slot="table-cell" data-mobile-label={mobileLabel} data-mobile-kind={mobileKind} data-mobile-tone={tone} className={cn("p-3 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0", className)} {...props}>
    {mobileLabel ? <span className="mobile-record-label" aria-hidden="true">{mobileLabel}</span> : null}
    <div className="mobile-record-value">{children}</div>
  </td>
}
function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return <caption data-slot="table-caption" className={cn("mt-4 text-sm text-muted-foreground", className)} {...props} />
}
export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption }
