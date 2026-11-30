import { OneSystemShell } from "@/components/onesystem/app-shell";
import { InvoiceConsole } from "@/components/onesystem/invoice-console";

export default function InvoicesPage() {
  return (
    <OneSystemShell activeHref="/finance/invoices" title="Invoices" description="Create customer invoices, keep drafts, track payments and download PDF copies.">
      <InvoiceConsole />
    </OneSystemShell>
  );
}
