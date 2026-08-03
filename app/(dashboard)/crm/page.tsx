import { OneSystemShell } from "@/components/onesystem/app-shell";
import { PeopleCrmConsole } from "@/components/onesystem/people-crm-console";

export default function CrmPage() {
  return (
    <OneSystemShell
      activeHref="/crm"
      title="People CRM"
      description="Create and maintain the people that catering jobs and quotations must reference."
    >
      <PeopleCrmConsole />
    </OneSystemShell>
  );
}
