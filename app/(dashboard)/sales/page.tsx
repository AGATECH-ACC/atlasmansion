import { OneSystemShell } from "@/components/onesystem/app-shell";
import { DailySalesInputConsole } from "@/components/onesystem/daily-sales-input-console";

export default function SalesPage() {
  return (
    <OneSystemShell
      activeHref="/sales"
      title="Daily Sales Input"
      description="Phase 1 daily habit for Atlantis FeedMe sales and Atlas / Atlantis Event Sales sharing."
    >
      <DailySalesInputConsole />
    </OneSystemShell>
  );
}
