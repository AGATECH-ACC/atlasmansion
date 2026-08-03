import { OneSystemShell } from "@/components/onesystem/app-shell";
import { ExpenseControlConsole } from "@/components/onesystem/expense-control-console";

export default function ExpensesPage() {
  return (
    <OneSystemShell
      activeHref="/finance/expenses"
      title="Expense Control"
      description="Enter, edit, approve, unapprove and delete expenses from the Finance module. Approved expenses update the live P&L and company dashboard."
    >
      <ExpenseControlConsole />
    </OneSystemShell>
  );
}
