"use client";

import { useEffect, useState } from "react";
import { RiAlarmWarningLine } from "@remixicon/react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type ConfirmDestructiveActionOptions = {
  action?: "delete" | "archive";
  itemName?: string;
  detail?: string;
};

type DeleteConfirmationRequest = {
  action: "delete" | "archive";
  detail: string;
  itemName: string;
  resolve: (confirmed: boolean) => void;
};

const defaultDetail = "This can change live Supabase data and may affect dashboards, linked records, or audit history.";
const listeners = new Set<(request: DeleteConfirmationRequest | null) => void>();
let activeRequest: DeleteConfirmationRequest | null = null;

function notifyListeners() {
  for (const listener of listeners) {
    listener(activeRequest);
  }
}

function settleRequest(confirmed: boolean) {
  const request = activeRequest;
  activeRequest = null;
  notifyListeners();
  request?.resolve(confirmed);
}

export function confirmDestructiveAction({
  action = "delete",
  itemName = "this record",
  detail = defaultDetail
}: ConfirmDestructiveActionOptions = {}) {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    if (activeRequest) {
      activeRequest.resolve(false);
    }

    activeRequest = { action, detail, itemName, resolve };
    notifyListeners();
  });
}

export function DeleteConfirmationHost() {
  const [request, setRequest] = useState<DeleteConfirmationRequest | null>(activeRequest);

  useEffect(() => {
    listeners.add(setRequest);
    setRequest(activeRequest);

    return () => {
      listeners.delete(setRequest);
    };
  }, []);

  if (!request) return null;

  const actionLabel = request.action === "archive" ? "Archive" : "Delete";

  return (
    <div
      aria-label={`${actionLabel} confirmation`}
      aria-modal="true"
      className="fixed inset-0 z-50 grid place-items-center bg-background/70 p-4 backdrop-blur-sm"
      role="dialog"
    >
      <div className="w-full max-w-md rounded-[1.25rem] border bg-background p-5 shadow-2xl sm:rounded-[1.75rem]">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <RiAlarmWarningLine className="size-5" />
          </div>
          <div className="min-w-0">
            <Badge className="mb-3 w-fit" variant="destructive">Caution</Badge>
            <h3 className="text-2xl font-semibold">{actionLabel} {request.itemName}?</h3>
            <p className="mt-2 text-sm text-muted-foreground">{request.detail}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button onClick={() => settleRequest(false)} type="button" variant="outline">
            Cancel
          </Button>
          <Button onClick={() => settleRequest(true)} type="button" variant="destructive">
            {actionLabel} record
          </Button>
        </div>
      </div>
    </div>
  );
}
