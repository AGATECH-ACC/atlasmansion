import { OneSystemShell } from "@/components/onesystem/app-shell";
import { FinanceReportConsole } from "@/components/onesystem/finance-report-console";
export default function ProfitAndLossPage() {
  return (
    <OneSystemShell
      activeHref="/finance/pnl"
      title="Profit & Loss"
      description="Review company performance, reconcile source records and export monthly P&L reports."
    >
      <FinanceReportConsole />
    </OneSystemShell>
  );
}
