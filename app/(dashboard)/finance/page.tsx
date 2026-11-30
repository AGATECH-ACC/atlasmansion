import { FinanceReportConsole } from "@/components/onesystem/finance-report-console";
import { OneSystemShell } from "@/components/onesystem/app-shell";
import { FinanceControlConsole } from "@/components/onesystem/finance-control-console";

export default function FinancePage() {
  return (
    <OneSystemShell
      activeHref="/finance"
      title="Finance"
      description="FeedMe revenue, catering income, expenses, supplier bills, payouts, cashflow, approval control and monthly P&L."
    >
      <FinanceReportConsole />
      <details className="rounded-3xl border bg-card p-4"><summary className="min-h-11 cursor-pointer font-medium">Supplier bills, payouts and finance queue</summary><FinanceControlConsole /></details>
    </OneSystemShell>
  );
}
