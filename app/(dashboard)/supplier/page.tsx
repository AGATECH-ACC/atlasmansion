import { OneSystemShell } from "@/components/onesystem/app-shell";
import { SupplierControlConsole } from "@/components/onesystem/supplier-control-console";

export default function SupplierPage() {
  return (
    <OneSystemShell
      activeHref="/supplier"
      title="Supplier Management"
      description="Maintain supplier master records used by expenses, supplier bills, inventory and purchase requests."
    >
      <SupplierControlConsole />
    </OneSystemShell>
  );
}
