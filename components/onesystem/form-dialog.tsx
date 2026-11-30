"use client";

import { RiCloseLine } from "@remixicon/react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FormDialogProps = {
  badge?: string; children: ReactNode; closeLabel: string; description?: string;
  onClose: () => void; open: boolean; testId?: string; title: string; widthClassName?: string;
};
export function FormDialog({ badge, children, closeLabel, description, onClose, open, testId, title, widthClassName = "max-w-5xl" }: FormDialogProps) {
  return <Dialog.Root open={open} onOpenChange={value => { if (!value) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm" />
      <Dialog.Content {...(!description ? { "aria-describedby": undefined } : {})}
        className={cn("workspace-dialog fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-2xl border bg-background p-4 shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl sm:p-5", widthClassName)}
        data-testid={testId} onPointerDownOutside={event => event.preventDefault()}>
        <div className="sticky -top-4 z-10 -mx-1 mb-5 flex items-start justify-between gap-3 border-b bg-background px-1 pb-4 pt-1 sm:-top-5">
          <div className="min-w-0">
            {badge ? <Badge className="mb-3 w-fit" variant="secondary">{badge}</Badge> : null}
            <Dialog.Title className="font-heading text-xl font-semibold sm:text-2xl">{title}</Dialog.Title>
            {description ? <Dialog.Description className="mt-2 text-sm text-muted-foreground">{description}</Dialog.Description> : null}
          </div>
          <Button aria-label={closeLabel} className="size-11 shrink-0 rounded-full" onClick={onClose} size="icon" type="button" variant="outline"><RiCloseLine className="size-4" /></Button>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
