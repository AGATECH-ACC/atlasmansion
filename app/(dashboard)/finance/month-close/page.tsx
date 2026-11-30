import { OneSystemShell } from "@/components/onesystem/app-shell";
import { MonthCloseControlConsole } from "@/components/onesystem/month-close-control-console";

export default function MonthClosePage() {
  return (
    <OneSystemShell
      activeHref="/finance/month-close"
      title="Month Close"
      description="Review and close monthly P&L reports. Reopen with a reason while preserving the previous report."
    >
      <MonthCloseControlConsole />
    </OneSystemShell>
  );
}
