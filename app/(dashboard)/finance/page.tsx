import { OneSystemShell } from "@/components/onesystem/app-shell";
import { FinanceControlConsole } from "@/components/onesystem/finance-control-console";

export default function FinancePage() {
  return (
    <OneSystemShell
      activeHref="/finance"
      title="Finance"
      description="FeedMe revenue, catering income, expenses, supplier bills, payouts, cashflow, approval control and monthly P&L."
    >
      <FinanceControlConsole />
    </OneSystemShell>
  );
}
