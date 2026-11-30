"use client";

import { FinanceReportConsole } from "@/components/onesystem/finance-report-console";

/** Close uses the canonical server ledger; totals are never editable inputs. */
export function MonthCloseControlConsole() {
  return <FinanceReportConsole monthClose />;
}
