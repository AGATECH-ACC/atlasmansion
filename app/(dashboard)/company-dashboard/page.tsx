import { OneSystemShell } from "@/components/onesystem/app-shell";
import { CompanyDashboardLiveConsole } from "@/components/onesystem/company-dashboard-live-console";

export default function CompanyDashboardPage() {
  return (
    <OneSystemShell
      activeHref="/company-dashboard"
      title="Company Dashboard"
      description="Company-level view of Atlas Maison performance, departments, operating coverage and current business position."
    >
      <CompanyDashboardLiveConsole />
    </OneSystemShell>
  );
}
