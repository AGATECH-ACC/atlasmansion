import { InventoryControlConsole } from "@/components/onesystem/inventory-control-console";
import { OneSystemShell } from "@/components/onesystem/app-shell";

export default function InventoryPage() {
  return (
    <OneSystemShell
      activeHref="/inventory"
      title="Inventory"
      description="Raw materials, packaging, stock counts, reorder levels, supplier purchases and owner approval."
    >
      <InventoryControlConsole />
    </OneSystemShell>
  );
}
