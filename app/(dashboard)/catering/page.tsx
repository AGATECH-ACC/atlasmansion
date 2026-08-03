import { OneSystemShell } from "@/components/onesystem/app-shell";
import { SalesPipelineConsole } from "@/components/onesystem/sales-pipeline-console";

export default function CateringPage() {
  return (
    <OneSystemShell
      activeHref="/catering"
      title="Catering CRM"
      description="Turn enquiries into quotations, deposits, production requirements, delivery tasks, balances, invoices and completion."
    >
      <SalesPipelineConsole mode="catering" testId="catering-crm-console" />
    </OneSystemShell>
  );
}
