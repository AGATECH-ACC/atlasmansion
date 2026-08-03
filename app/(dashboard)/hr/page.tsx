import { OneSystemShell } from "@/components/onesystem/app-shell";
import { HrControlConsole } from "@/components/onesystem/hr-control-console";

export default function HRPage() {
  return (
    <OneSystemShell
      activeHref="/hr"
      title="HR"
      description="Create staff records, assign ERP roles, control outlet access and keep shift coverage auditable."
    >
      <HrControlConsole />
    </OneSystemShell>
  );
}
