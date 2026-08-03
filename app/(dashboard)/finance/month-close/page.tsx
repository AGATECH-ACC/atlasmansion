import { OneSystemShell } from "@/components/onesystem/app-shell";
import { MonthCloseControlConsole } from "@/components/onesystem/month-close-control-console";

export default function MonthClosePage() {
  return (
    <OneSystemShell
      activeHref="/finance/month-close"
      title="Month Close"
      description="Prepare, approve and correct immutable monthly finance snapshots from revenue, expenses, AR and supplier bill data."
    >
      <MonthCloseControlConsole />
    </OneSystemShell>
  );
}
