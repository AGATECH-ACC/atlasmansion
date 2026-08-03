"use client";

import { RiCloseLine } from "@remixicon/react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FormDialogProps = {
  badge?: string;
  children: ReactNode;
  closeLabel: string;
  description?: string;
  onClose: () => void;
  open: boolean;
  testId?: string;
  title: string;
  widthClassName?: string;
};

export function FormDialog({
  badge,
  children,
  closeLabel,
  description,
  onClose,
  open,
  testId,
  title,
  widthClassName = "max-w-5xl"
}: FormDialogProps) {
  if (!open) return null;

  return (
    <div
      aria-label={title}
      aria-modal="true"
      className="fixed inset-0 z-50 grid place-items-center bg-background/70 p-3 backdrop-blur-sm sm:p-4"
      data-testid={testId}
      role="dialog"
    >
      <div
        className={cn(
          "max-h-[calc(100svh-2rem)] w-full overflow-y-auto rounded-[1.25rem] border bg-background p-4 shadow-2xl sm:rounded-[1.75rem] sm:p-5",
          widthClassName
        )}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            {badge ? <Badge className="mb-3 w-fit" variant="secondary">{badge}</Badge> : null}
            <h3 className="font-heading text-2xl font-semibold">{title}</h3>
            {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
          </div>
          <Button aria-label={closeLabel} className="size-9 rounded-full" onClick={onClose} size="icon" type="button" variant="outline">
            <RiCloseLine className="size-4" />
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
