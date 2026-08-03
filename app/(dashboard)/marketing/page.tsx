import { OneSystemShell } from "@/components/onesystem/app-shell";
import { MarketingControlConsole } from "@/components/onesystem/marketing-control-console";

export default function MarketingPage() {
  return (
    <OneSystemShell
      activeHref="/marketing"
      title="Marketing"
      description="Campaigns, channels, content calendar, promotions, customer segments and demand signals."
    >
      <MarketingControlConsole />
    </OneSystemShell>
  );
}
