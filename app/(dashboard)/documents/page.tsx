import { OneSystemShell } from "@/components/onesystem/app-shell";
import { DocumentsControlConsole } from "@/components/onesystem/documents-control-console";

export default function DocumentsPage() {
  return (
    <OneSystemShell
      activeHref="/documents"
      title="Documents"
      description="Receipts, quotation PDFs, invoice PDFs, supplier bills, delivery proof, import files and attachments in Supabase Storage."
    >
      <DocumentsControlConsole />
    </OneSystemShell>
  );
}
